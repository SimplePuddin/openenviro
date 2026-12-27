"""Check each annual rate against a high-precision closed form and the unmodified SDKs.

All schedules except the identified public examples are synthetic. A match
within a printed interval does not establish 3.02 workbook or field validation.
"""
import argparse
from copy import deepcopy
from decimal import Decimal as D, localcontext
import json
from math import isclose
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE / 'studio'))
from methane_comparison import compare, example
from bounds import response
from openenviro.landfill_gas import LandfillGasWasteYear, project_landfill_gas


NODE = """
import {readFileSync} from 'node:fs'
import {projectLandfillGas} from './packages/core/src/landfillGasV2.ts'
const runs = JSON.parse(readFileSync(0, 'utf8')).map(({start,end,masses,k,l0}) =>
  projectLandfillGas({legacy_R10:true,
    waste: masses.map((annualLandfill,i) => ({year:start+i,annualLandfill})),
    decayRate:k, methanePotential:l0, endYear:end
  }).rows.map(r => r.methaneVolume))
console.log(JSON.stringify(runs))
"""


def require(test, label):
    if not test:
        raise ValueError('Methane comparison audit failed: ' + label)


def close(a, b, label):
    # Exact zero on a zero reference. The smallest nonzero audit result is representable.
    require(isclose(a, float(b), abs_tol=0, rel_tol=1e-12), label)


def schedules():
    def case(masses, k=.05, l0=170, start=2020, period=4, source='Synthetic'):
        return dict(start=start, end=start+period, k=k, l0=l0, masses=masses, source=source)

    tests = {
        'first': case([200000]),
        'gap': case([0, 0, 1234.5, 0, 1e9], start=1),
        'gap-control': case([0, 0, 1234.5, 0, 0], start=1),
        'decay-zero': case([1, 2, 3], k=0),
        'potential-zero': case([100], l0=0),
        'no-intake': case([0]),
        'min-positive': case([1e-12], k=1e-12, l0=1e-12),
        'max-inputs': case([1e9] * 80, k=1, l0=1000, start=9859, period=140,
                           source='Öğretim · Prüfung · ' + 'a' * 160),
        'long-tail': case([1], k=1, period=140),
    }
    for k in [0, .02, .04, .05, .10, .30, 1]:
        tests[f'full-{k}'] = case([i * 1234.5 if i % 7 else 0 for i in range(80)], k=k, period=140)
    # Archived NC DEQ Robeson report. Bound nearest-Mg ambiguity at both extremes.
    for label, mass in [('low', 72726.5), ('reported', 72727), ('high', 72727.5)]:
        tests['robeson-' + label] = case([mass, mass], k=.04, l0=100, start=1985, period=2,
                                        source='NC DEQ 80228, Robeson Phase 1, 2006')
    return tests


def oracle(q):
    """80-digit geometric sum over the same one-year integration interval.

    Compute each calendar year directly from all earlier masses. No numerical
    recurrence or loop over ten equally spaced ages from either engine is used.
    """
    with localcontext() as ctx:
        ctx.prec = 80
        k, l0 = D(str(q['k'])), D(str(q['l0']))
        h = k / 10
        first = l0 * (1 - (-k).exp())
        right = first * h / (h.exp() - 1) if k else D(0)
        left = first * h / (1 - (-h).exp()) if k else D(0)
        # Check the separate analytical response already used in annual studies.
        for mode, factor in [('left', left), ('right', right), ('integral', first)]:
            close(response(q['k'], mode) * q['l0'], factor, mode)
        n = q['end'] - q['start'] + 1
        weights = [(-k * age).exp() for age in range(n)]
        masses = [D(str(m)) for m in q['masses']]
        values = []
        for i in range(n):
            mass = sum((m * weights[i-j-1] for j, m in enumerate(masses[:i])), D(0))
            values.append((right * mass, left * mass, first * mass))
        return values


def check_years(label, q, years, ts):
    expected = oracle(q)
    py = project_landfill_gas([LandfillGasWasteYear(q['start']+i, m)
                              for i, m in enumerate(q['masses'])],
                              q['k'], q['l0'], end_year=q['end'], legacy_R10=True)['rows']
    for index, (row, p, t, (right, left, integral)) in enumerate(
            zip(years, py, ts, expected, strict=True)):
        context = f"{label} year {index + q['start']}"
        require(row['year'] == q['start'] + index == p['year'], context)
        accepted = q['masses'][index] if index < len(q['masses']) else 0
        require(row['accepted'] == accepted == p['accepted_mass'], context + ' intake')
        require(right <= integral <= left, context + ' integral')
        close(row['legacy'], right, context + ' legacy')
        close(row['legacy'], t, context + ' TypeScript')
        close(row['legacy'], p['methane_volume'], context + ' Python')
        close(row['worksheet'], left, context + ' worksheet')
        require(row['delta'] == row['worksheet'] - row['legacy'] and row['delta'] >= 0,
                context + ' delta')


def invalid(base):
    yield None
    yield []
    yield dict(base, worksheet=42)
    yield dict(base, years=[])
    for key in base:
        yield {k:v for k, v in base.items() if k != key}
        for bad in (None, True, [], {}, ''):
            yield dict(base, **{key: bad})
    for k, v in [('start', 0), ('start', 2020.), ('end', 2021.), ('end', 2020),
                 ('end', 2161), ('masses', [1]*6), ('masses', (1,)), ('source', 42)]:
        yield dict(base, **{k: v})
    yield dict(base, start=9999, end=10000)
    yield dict(base, start=9998, end=10000)
    yield dict(base, masses=[0]*81, end=2100)
    for s in [' ', ' a', 'a ', 'a\nb', 'a\x00b', 'a\u202eb', '\ud800', 'x'*181]:
        yield dict(base, source=s)
    for key, high in [('k', 1), ('l0', 1000), ('masses', 10**9)]:
        for bad in [-1, 1e-13, high+1, 10**401, float('nan'), float('inf'),
                    -float('inf'), None, False, '1', [], {}]:
            yield dict(base, **{key: [0, bad] if key == 'masses' else bad})


def check_example(ref):
    require(ref['year'] == 2021 and ref['source'] == 'EPA-600/R-05/047, Example 2 p. 14'
            and ref['k'] == .05 and ref['l0'] == 170
            and ref['assumptions'] == 'INFERRED_CAA_DEFAULTS_AND_ANNUAL_VOLUME',
            'Example 2 provenance')
    printed = [('run1', 25860000, 5000), ('run2', 1662000, 500), ('combined', 27520000, 5000)]
    for row, values, schedule in zip(ref['rows'], printed, [*ref['runs'], ref], strict=True):
        label, published, rounding = values
        require((row['id'], row['published'], row['rounding']) == values, label)
        final = schedule['years'][-1]
        require(row['delta'] == final['delta'], label + ' delta')
        for key, match in [('legacy', False), ('worksheet', True)]:
            require(row[key] == final[key], label + ' value')
            require((abs(row[key] - published) <= rounding) is match
                    and row[key + 'Match'] is match, label + ' rounding')
            close(row[key + 'Percent'], 100*(row[key]/published-1), label + ' percentage')


def run():
    queries = schedules()
    reports = {}
    for label, inputs in queries.items():
        request = deepcopy(inputs)
        report = compare(request)
        require(report['inputs'] == request == inputs
                and report['schema'] == 'oe-methane-comparison/1'
                and report['lastIntakeYear'] == inputs['start'] + len(inputs['masses']) - 1
                and report['zeroAfterLastInput'] is True, label + ' input binding')
        request['masses'].clear()
        require(report['inputs'] == inputs, label + ' detached record')
        reports[label] = report
    require([y['worksheet'] for y in reports['gap']['years']] ==
            [y['worksheet'] for y in reports['gap-control']['years']], 'future mass leakage')
    for case in ('low', 'reported', 'high'):
        for row, target in zip(reports['robeson-'+case]['years'][1:], [285700, 560300], strict=True):
            require(abs(row['worksheet'] - target) <= 50 < abs(row['legacy'] - target),
                    'Robeson rounding intervals')

    ref = example()
    check_example(ref)
    # Independent schedule construction includes an 81-cohort SDK run for the sum.
    masses = [100000 if y <= 2000 else 200000 for y in range(1940, 2021)]
    for label, start, intake, result in zip(
            ['run1', 'run2', 'combined'], [1940, 2020, 1940], [masses[:-1], [200000], masses],
            [*ref['runs'], ref], strict=True):
        queries[label] = dict(start=start, end=2021, masses=intake, k=.05, l0=170, source=ref['source'])
        reports[label] = result
        if label != 'combined':
            require(result['inputs'] == queries[label], 'published input schedule')

    calc = subprocess.run(['node', '--import', './tools/connect/deny_net.mjs',
                           '--input-type=module', '-e', NODE], cwd=ROOT, check=True,
                          input=json.dumps(list(queries.values()), allow_nan=False).encode(),
                          stdout=subprocess.PIPE, timeout=60)
    count = 0
    for (label, query), ts in zip(queries.items(), json.loads(calc.stdout), strict=True):
        report = reports[label]
        require(report['methods'] == dict(legacy='FOD-R10/1', worksheet='FOD-L10/1',
                                          delta='worksheet-minus-legacy')
                and report['quantity'] == 'GENERATED_METHANE'
                and report['projectWritten'] is False and report['externalAcceptance'] == 'NOT_ASSERTED'
                and report['reference'] == 'OPEN_REFERENCE_DISCREPANCY'
                and report['workbookExecution'] == 'NOT_PERFORMED', label + ' scope')
        check_years(label, query, report['years'], ts)
        count += len(report['years'])

    refused = 0
    for malformed in invalid(queries['first']):
        try:
            compare(malformed)
        except ValueError:
            refused += 1
        else:
            raise ValueError('Malformed query accepted')
    return dict(schema='oe-methane-comparison-audit/1', status='PASS', cases=len(queries),
                annualRows=count, refused=refused, reference=ref['reference'], projectWritten=False,
                workbookExecution='NOT_PERFORMED', externalAcceptance='NOT_ASSERTED',
                example=ref['rows'],
                legacyMatches=sum(row['legacyMatch'] for row in ref['rows']),
                worksheetMatches=sum(row['worksheetMatch'] for row in ref['rows']),
                annualChecks=['Python SDK', 'TypeScript core', '80-digit geometric series'],
                robeson='LEFT_WITHIN_PRINTED_INTERVALS_AT_BOTH_MASS_BOUNDS')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    result = run()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open('x', encoding='utf-8', newline='\n') as f:
        json.dump(result, f, indent=2, allow_nan=False)
        f.write('\n')
    print('METHANE COMPARISON PASS', result['cases'], result['annualRows'], result['refused'],
          result['reference'])


if __name__ == '__main__':
    main()
