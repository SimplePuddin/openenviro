"""Compare M14.02 outputs with the TypeScript source in the local repository.

Run with the SDK's Python executable. Node must support TypeScript stripping.
No additional Python or JavaScript dependencies are needed. This is a separate
check, not a requirement for running the Python unit test suite.
"""

import argparse
from dataclasses import asdict, is_dataclass
import json
import math
from pathlib import Path
import subprocess
import sys

from openenviro import (
    AnnualWasteInput, allocate_waste, calculate_landfill_schedule,
    calculate_landfill_year, daily_waste, project_landfill_schedule, project_population,
)

NODE_PROGRAM = r'''
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const payload = JSON.parse(readFileSync(0, "utf8"));
const load = name => import(pathToFileURL(resolve(payload.source, name + ".ts")).href);
const waste = await load("waste");
const allocation = await load("wasteAllocation");
const annual = await load("landfillWaste");
const methods = {...waste, ...allocation, ...annual};
if (!payload.skipPopulation) Object.assign(methods, await load("population"));
const outputs = payload.cases.map(({method, args}) => methods[method](...args));
console.log(JSON.stringify(outputs));
'''


def camel(key):
    head, *tail = key.split('_')
    return head + ''.join(x[0].upper() + x[1:] for x in tail)


def js(value):
    if is_dataclass(value):
        value = asdict(value)
    if isinstance(value, dict):
        return {camel(k): js(v) for k, v in value.items()}
    if isinstance(value, (tuple, list)):
        return [js(x) for x in value]
    return value


def compare(a, b, path):
    """Return number of scalar comparisons; fail with precise mismatched path."""
    if isinstance(a, dict):
        if not isinstance(b, dict) or a.keys() != b.keys():
            raise AssertionError(f'{path}: object keys differ')
        return sum(compare(a[k], b[k], f'{path}.{k}') for k in a)
    if isinstance(a, list):
        if not isinstance(b, list) or len(a) != len(b):
            raise AssertionError(f'{path}: array lengths differ')
        return sum(compare(x, y, f'{path}[{i}]') for i, (x, y) in enumerate(zip(a, b)))
    if isinstance(a, (float, int)) and not isinstance(a, bool):
        ok = isinstance(b, (float, int)) and not isinstance(b, bool) and math.isclose(a, b, rel_tol=1e-12, abs_tol=1e-7)
    else:
        ok = a == b and type(a) is type(b)
    if not ok:
        raise AssertionError(f'{path}: Python={a!r}; TypeScript={b!r}')
    return 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--typescript-root', type=Path,
                        default=Path(__file__).resolve().parents[3] / 'packages/core/src')
    parser.add_argument('--skip-population', action='store_true',
                        help='Explicit partial check when population.ts is unavailable')
    options = parser.parse_args()
    cases = []
    expected = []

    def add(name, arguments, result):
        cases.append({'method': name, 'args': js(arguments)})
        expected.append(js(result))

    if not options.skip_population:
        for args in [(2008,851292,2025,1123693,2060), (2000,100,2010,200,2020),
                     (2000,100,2010,200,2010), (2000,100,2010,100,2050),
                     (2000,200,2010,150,2020), (2000,200,2010,100,2020)]:
            add('projectPopulation', args, project_population(*args))
    for args in [(1990578,1.1), (1000000,1), (0,1.1), (1000,0), (12.5,0.8)]:
        add('dailyWaste', args, daily_waste(*args))
    for mass in (0, 0.001, 1000, 2189.6358, 1e6):
        for r in (0, 0.3, 0.6, 1):
            for c in (0, 0.5, 0.7, 1):
                args = (mass, r, c)
                add('allocateWaste', args, allocate_waste(*args))
    for inputs in [AnnualWasteInput(2031,1000000,1,.3,.5),
                   AnnualWasteInput(2032,1000000,1,.3,.5,.1,366),
                   AnnualWasteInput(2033,0,1,.3,.5),
                   AnnualWasteInput(2034,1000000,1,1,.5),
                   AnnualWasteInput(2035,1000000,1,0,0,0,300)]:
        add('calculateLandfillYear', [inputs], calculate_landfill_year(inputs))
    inputs = [AnnualWasteInput(2031+i,1e6+i*15000,1+i*.01,i/40,.8-i/50,i/100,365+i%2) for i in range(30)]
    add('calculateLandfillSchedule', [inputs], calculate_landfill_schedule(inputs))
    reference = dict(base_year=2025,base_population=1123693,annual_population_growth=.016471447950239335,start_year=2031,end_year=2060,base_waste_rate=1.1,recycling_fraction=.3,compost_fraction_of_residual=.5)
    for patch in ({}, {'recycling_fraction':.6,'compost_fraction_of_residual':.7},
                  {'compost_reject_fraction':.1}, {'days_in_year':300},
                  {'annual_population_growth':-.02,'annual_waste_rate_growth':.03},
                  {'recycling_fraction':1}, {'base_population':0},
                  {'annual_population_growth':-1,'start_year':2025,'end_year':2026},
                  {'start_year':2025,'end_year':2025}):
        args = reference | patch
        add('projectLandfillSchedule', [args], project_landfill_schedule(**args))
    try:
        result = subprocess.run(['node','--experimental-strip-types','--input-type=module','-e',NODE_PROGRAM],
            input=json.dumps({'source':str(options.typescript_root.resolve()), 'skipPopulation':options.skip_population,'cases':cases}, allow_nan=False),
            capture_output=True, text=True, encoding='utf-8', timeout=60, check=True)
        actual = json.loads(result.stdout)
        if len(actual) != len(expected):
            raise AssertionError('Unexpected result count')
        count = sum(compare(a, b, f"{i+1}:{cases[i]['method']}") for i,(a,b) in enumerate(zip(expected,actual)))
    except (OSError, subprocess.SubprocessError, ValueError, AssertionError) as exc:
        print(f'Parity check failed: {exc}', file=sys.stderr)
        if isinstance(exc, subprocess.CalledProcessError):
            print(exc.stderr, file=sys.stderr)
        return 1
    print(f'M14.02 parity: {len(cases)} cases, {count} scalar fields matched.')
    if options.skip_population:
        print('PARTIAL: population.ts was explicitly excluded.')
    else:
        print('Population, daily waste, allocation and annual waste checks completed.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
