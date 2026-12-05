"""Deterministic cross-language city regression and shared schema rejection checks."""
from argparse import ArgumentParser
from copy import deepcopy
from dataclasses import replace
import json
import math
from pathlib import Path
import random
import subprocess
import sys

from openenviro import CityScenario, ValidationError
from verify_m1402_parity import compare, js
from verify_m1404_parity import ts

NODE_PROGRAM = r'''
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {source,valid,invalid}=JSON.parse(readFileSync(0,'utf8'));
const load=name=>import(pathToFileURL(resolve(source,name+'.ts')).href);
const {parseCityScenario}=await load('cityScenario');
const {evaluateComparisonScenario}=await load('scenarioComparison');
const values=valid.map(value=>{
 const r=evaluateComparisonScenario(parseCityScenario(value));
 return {scenario:r.scenario,metrics:r.metrics,schedule:r.city.schedule,
         capacity:r.capacity,geometry:r.geometry,gas:r.gas};
});
const rejections=invalid.map(value=>{
 try {parseCityScenario(value);return false;}
 catch(e) {return e instanceof RangeError || e instanceof TypeError;}
});
console.log(JSON.stringify({values,rejections}));
'''


def valid_cases():
    ref = CityScenario.sakarya_reference()
    rng = random.Random(1407)
    cases = []
    # Stratified duration and represented day counts, seeded varying city inputs.
    for i in range(24):
        base = 1990 + i * 2
        start = base + i % 9
        duration = (1, 4, 12, 30, 50, 80)[i % 6]
        end = start + duration - 1
        p = replace(ref.projection, base_year=base, start_year=start, end_year=end,
            base_population=rng.randint(10_000, 4_000_000),
            base_waste_rate=rng.randint(35, 200)/100,
            annual_population_growth=rng.randint(-25, 35)/1000,
            annual_waste_rate_growth=rng.randint(-15, 25)/1000,
            recycling_fraction=rng.randint(0, 10)/10,
            compost_fraction_of_residual=rng.randint(0, 10)/10,
            compost_reject_fraction=rng.randint(0, 5)/10,
            days_in_year=(250, 300, 365, 366)[i % 4])
        cases.append(replace(ref, id=f'regression-{i+1}', name=f'Regression {i+1}',
            city_name='\u0130stanbul' if i % 2 else 'Sakarya', origin='user-defined',
            note='Deterministic synthetic screening input, not observed data.',
            design_year=(start, (start+end)//2, end)[i % 3], projection=p))
    return cases


def invalid_cases():
    ref = CityScenario.sakarya_reference().to_dict()
    def patch(path, value):
        result = deepcopy(ref)
        target = result
        for key in path[:-1]: target = target[key]
        target[path[-1]] = value
        return result
    missing = deepcopy(ref); del missing['projection']['baseYear']
    return [
        ('schema version',patch(['schemaVersion'],2)),
        ('identifier',patch(['id'],'invalid id')),
        ('empty city',patch(['city','name'],' ')),
        ('missing field',missing),
        ('unknown field',patch(['projection','unknown'],0)),
        ('negative population',patch(['projection','basePopulation'],-1)),
        ('negative waste rate',patch(['projection','baseWasteRate'],-1)),
        ('growth below -1',patch(['projection','annualPopulationGrowth'],-1.01)),
        ('recycling above one',patch(['projection','recyclingFraction'],1.01)),
        ('negative rejects',patch(['projection','compostRejectFraction'],-.01)),
        ('invalid days',patch(['projection','daysInYear'],367)),
        ('design year outside period',patch(['designYear'],2061)),
    ]


def assert_close(a,b,label):
    if not math.isclose(a,b,rel_tol=1e-12,abs_tol=1e-7):
        raise AssertionError(f'{label}: {a!r} != {b!r}')


def check_balances(schedule):
    """Independent conservation checks for either language's normalized schedule."""
    cumulative=0.0
    for row in schedule['rows']:
        y=row['year']
        for prefix in ('daily','annual'):
            generated=row[prefix+'Generated']
            destinations=math.fsum(row[prefix+s] for s in ('Recycled','CompostRetained','Landfill'))
            assert_close(generated,destinations,f'{y} {prefix} balance')
        cumulative+=row['annualLandfill']
        assert_close(cumulative,row['cumulativeLandfill'],f'{y} cumulative landfill')
    assert_close(cumulative,schedule['totalLandfillMass'],'lifetime mass')
    return 3*len(schedule['rows'])+1


def main():
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('--typescript-root',type=Path,default=Path(__file__).resolve().parents[3]/'packages/core/src')
    options=parser.parse_args()
    cases=valid_cases(); invalid=invalid_cases()
    try:
        for name,value in invalid:
            try: CityScenario.from_dict(value)
            except ValidationError: pass
            else: raise AssertionError(f'Python accepted invalid {name}')
        proc=subprocess.run(['node','--experimental-strip-types','--input-type=module','-e',NODE_PROGRAM],
            input=json.dumps(dict(source=str(options.typescript_root.resolve()),valid=[s.to_dict() for s in cases],invalid=[v for _,v in invalid]),allow_nan=False),
            capture_output=True,text=True,encoding='utf-8',timeout=180,check=True)
        actual=json.loads(proc.stdout)
        if len(actual['values'])!=len(cases) or len(actual['rejections'])!=len(invalid):
            raise AssertionError('Unexpected result count')
        fields=0; balances=0; roundtrip_fields=0
        for s,b in zip(cases,actual['values']):
            a=s.simulate()
            expected=dict(scenario=s.to_dict(),metrics=a.metrics,schedule=js(a.schedule),capacity=ts(a.landfill.capacity),geometry=ts(a.landfill.geometry),gas=ts(a.gas_scenario))
            fields+=compare(expected,b,s.id)
            balances+=check_balances(expected['schedule'])+check_balances(b['schedule'])
            roundtrip_fields+=compare(s.to_dict(),CityScenario.from_json(s.to_json()).to_dict(),s.id+' JSON roundtrip')
        for (name,_),rejected in zip(invalid,actual['rejections']):
            if rejected is not True: raise AssertionError(f'TypeScript accepted invalid {name}')
    except (OSError,subprocess.SubprocessError,ValueError,AssertionError,KeyError) as exc:
        print(f'M14.07 extended parity failed: {exc}',file=sys.stderr)
        if isinstance(exc,subprocess.CalledProcessError): print(exc.stderr,file=sys.stderr)
        return 1
    print(f'M14.07 parity: {len(cases)+len(invalid)} cases, {fields} scalar fields matched, {len(invalid)} matching rejections.')
    print(f'Independent material conservation checks: {balances}.')
    print(f'Python JSON roundtrip fields: {roundtrip_fields}.')
    return 0


if __name__=='__main__': raise SystemExit(main())
