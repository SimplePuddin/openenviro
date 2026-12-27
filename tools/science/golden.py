"""One set of versioned cases for SDK parity and independent numerical checks."""
from copy import deepcopy
from decimal import Decimal
from math import exp
from pathlib import Path
import json
import subprocess
import sys

from jsonschema import Draft202012Validator

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / 'studio'))
from waste_case import CASE, ROOT, annual_input, route_node, run
from openenviro import LandfillGasWasteYear, project_landfill_gas, stream_totals, split_stream, ValidationError

def same(a, b):
    if type(a) in (int, float):
        assert type(b) in (int, float) and (a == b or abs(a-b) < 1e-9 * abs(a)), (a,b)
    elif isinstance(a, dict):
        assert a.keys() == b.keys(), (a.keys(), b.keys())
        for k in a:
            same(a[k], b[k])
    elif isinstance(a, list):
        for x, y in zip(a,b,strict=True):
            same(x,y)
    else:
        assert a == b, (a,b)


def refused(fn, error=ValidationError):
    try:
        fn()
    except error:
        return
    raise AssertionError('Invalid case accepted')


def methane(case, engines):
    start = case['start']
    waste = [LandfillGasWasteYear(start+i,m) for i,m in enumerate(case['masses'])]
    def sdk(**kwargs):
        return project_landfill_gas(waste, case['k'], case['L0'], end_year=case['end'], **kwargs)
    refused(lambda: sdk(legacy_R10='false'))
    both = [sdk(), sdk(legacy_R10=True)]
    for i, result in enumerate(both):
        rows = [[r['year'],r['methane_volume']] for r in result['rows']]
        same(rows,engines[i])
        # Direct double sum over all cohorts, independent of the production recurrence.
        for year, value in rows:
            direct = sum(case['k'] * case['L0'] * mass / 10 *
                         exp(-case['k'] * (year-start-n-1+j/10))
                         for n,mass in enumerate(case['masses'][:year-start]) for j in range(i,i+10))
            same(direct,value)
    series = [dict(rows) for rows in engines]
    for year in series[0]:
        same(series[0][year],series[1][year] * exp(case['k']/10))
    for year, printed in case['printed']:
        val = Decimal(printed)
        tol = (Decimal(10) ** val.as_tuple().exponent)/2 if val else 0
        assert abs(Decimal(str(series[0][year])) - val) <= tol, year
    if 'expected_L10' in case:
        for i, mode in enumerate(('expected_L10','expected_R10')):
            same(case[mode], series[i][case['end']])
    else:
        assert [x[0] for x in case['printed']] == list(range(1967,2108))
        assert sum(Decimal(v)>0 for _,v in case['printed']) == 140


def invalid_jobs(job):
    for field, bad in [('mass_wet',-1),('moisture',True),('moisture',1.1),('VS',-1),
                       ('C_bio',1),('ash',.5),('fd',None),('BMP',100),('LHV',None),
                       ('provenance',{'source_type':'measurement','reference':' '})]:
        copy = deepcopy(job)
        copy['stream']['fractions'][0][field] = bad
        yield copy
    for name in ('missing','duplicate','gap','double','negative','units','extra','id'):
        copy = deepcopy(job)
        r = copy['matrix']['landfill']
        if name == 'missing':
            del r['kitchen']
        elif name == 'duplicate':
            copy['stream']['fractions'].append(copy['stream']['fractions'][0])
        elif name == 'gap':
            r['kitchen'] = .9
        elif name == 'double':
            copy['matrix']['second'] = r
        elif name == 'negative':
            r['glass'] = -1
        elif name == 'units':
            copy['stream']['basis'] = 'kg/day'
        elif name == 'extra':
            copy['stream']['fractions'][0]['extra'] = 4
        else:
            copy['stream']['id'] = ''
        yield copy


def main():
    schema = json.loads((ROOT / 'docs/schemas/waste-stream-v1.schema.json').read_bytes())
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)
    case = json.loads(CASE.read_bytes())
    result = run(case)
    same(86205.81, result['annual']['estimated_collected_t'])
    same(232.39 * 366, annual_input(case,0)['estimated_collected_t'])
    same(238.68 * 366, annual_input(case,366)['estimated_collected_t'])
    refused(lambda: run(case,367),ValueError)
    assert result['city_generation_verified'] is result['field_calibrated'] is False
    jobs, expected = [], []
    for name,(water,lhv) in {'dry':(.45,9),'middle':(.525,7.5),'wet':(.60,6)}.items():
        group = result['profiles'][name]
        stream = group['stream']
        validator.validate(stream)
        values = group['totals']
        same(86205.81 * water,values['water'])
        same(86205.81 * lhv,values['energy_GJ'])
        same(lhv,values['LHV'])
        scenarios = group['scenarios']
        assert set(scenarios) == {'S0','S1','S2','S3'}
        for key, g in scenarios.items():
            for feed in g['feeds'].values():
                validator.validate(feed)
            for field, residual in g['residuals'].items():
                assert abs(residual) < 1e-9 * max(1, values[field])
            for gate, share in {'S0':{'landfill':1},'S1':{'mrf':.255905,'compost':.5428*.65},
                                'S2':{'ad':.5428*.8,'rdf':.1797*.8+(.0422+.0655+.0064)*.65+.0899*.15},
                                'S3':{'wte':1}}[key].items():
                same(86205.81 * share,g['gates'][gate]['mass_wet'])
            jobs.append(dict(stream=stream,matrix=g['matrix'],source=g['source']))
            expected.append(dict(input=values,feeds=g['feeds'],totals=g['gates']))
        assert scenarios['S2']['gates']['rdf']['LHV'] > values['LHV']
        assert scenarios['S2']['gates']['ad']['LHV'] < values['LHV']
        # Subsequent gates must inherit the exact composition of the inlet.
        feed = scenarios['S2']['feeds']['rdf']
        ids = [r['id'] for r in feed['fractions']]
        next_gate = route_node(feed,{'keep':dict.fromkeys(ids,1),'empty':dict.fromkeys(ids,0)},g['source'])
        same(stream_totals(feed),next_gate['gates']['keep'])
        assert next_gate['gates']['empty']['LHV'] is None
    invalid = list(invalid_jobs(jobs[0]))
    for item in invalid:
        refused(lambda: split_stream(item['stream'],item['matrix'],item['source']))
    gas = [json.loads(file.read_bytes()) for file in sorted((ROOT/'golden-cases').glob('*.json'))]
    assert len(gas) == 2
    payload = json.dumps(dict(gas=gas,jobs=jobs,invalid=invalid),allow_nan=False).encode()
    actual = json.loads(subprocess.check_output(['node',str(HERE/'golden.mjs')],cwd=ROOT,input=payload))
    same(expected,actual['feeds'])
    for source, model in zip(gas,actual['gas'],strict=True):
        methane(source,model)
    print('PASS | L10/R10, EPA Example 2, Rose Hill 140/140 positive years at printed precision')
    print('PASS | WasteStream/1, 12 balances, 18 invalid inputs, TS/Python relative error < 1e-9')

if __name__ == '__main__':
    main()
