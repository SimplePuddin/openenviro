#!/usr/bin/env python3
"""Independent terminal allocation oracle, cross-language replay and refusal evidence."""
import argparse
from copy import deepcopy
import json
from pathlib import Path
import tempfile
import sys
from terminal_intake import inspect_intake, preview_intake, digest, shared
from material_routing import material, inspect_routing
from connected_material import inspect_connected
from verify_network import clean_source_identity, compare
from verify_material_routing import run, require, near

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = tuple(ROOT/'data/material'/name for name in ('material-analytic.openenviro','routing-analytic.plan.json','connected-mrf-analytic.plan.json','intake-analytic.plan.json'))
NODE = ['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','tools/facility/terminal_intake.mjs']
PYTHON = [sys.executable,'-B','tools/facility/terminal_intake.py']
EXPECTED = {'digester':(2.5,1.25,1.25),'compost':(2.5,1.25,1.25),'thermal':(14.5,5.9,8.6),'landfill':(34.5,11.4,23.1),'external':(36,7.2,28.8),'unresolved':(10,5,5)}


def oracle(r):
    require(r['status']=='PREVIEW' and r['application']=='NOT_APPLIED' and r['authenticity']=='NOT_ESTABLISHED','Preview must never authorize a write or claim authentication')
    require(r['basis']['designYear']==2027 and r['basis']['representedDays']==365,'Independent year oracle')
    require(set(d['id'] for d in r['destinations'])==set(EXPECTED),'Destination inventory')
    for d in r['destinations']:
        for k,v in zip(('wetMass','waterMass','dryMass'),EXPECTED[d['id']]):
            near(d['daily'][k],v);near(d['annual'][k],v*365)
    for k,v in dict(wetMass=100,waterMass=32,dryMass=68,biodegradableDryMass=39,remainingDryMass=29,uncharacterizedDryMass=9.56).items():
        near(r['closure']['selected'][k],v);near(r['annual']['selected'][k],v*365)
    for k,v in dict(C=28.2,H=4.08,O=24.4,N=1.08,S=.34,P=.34).items():
        near(r['closure']['selected']['elementMasses'][k],v);near(r['annual']['selected']['elementMasses'][k],v*365)
    require([a['linkIndex'] for a in r['allocations']]==[1,2,3,4,5,7,8,9,10],'Independent terminal ownership oracle')
    near(r['closure']['availableSourceWetMass'],100);near(r['closure']['outsideSelectionWetMass'],0)
    require(r['annual']['unit']=='t/represented-design-year' and r['annual']['days']==365,'Independent time basis')
    for c,w,h in zip(r['closure']['byComponent'],(60,40),(12,20)):
        near(c['wetMass'],w);near(c['waterMass'],h)


def write_new(path, data):
    with path.open('xb') as f:
        f.write(data)


def verify(example_out):
    original=tuple(p.read_bytes() for p in FIXTURES);hashes=[digest(x) for x in original]
    a,r,c,p=original;template=shared.read_json(p)
    positives=[];rejections=[];numeric=0;cli_checks=0
    with tempfile.TemporaryDirectory(prefix='oe terminal intake ') as td:
        folder=Path(td)
        def positive(name, data, checks):
            nonlocal numeric
            files=[]
            for i,raw in enumerate(data):
                path=folder/f'{name}-{i}.json';write_new(path,raw);files.append(path)
            expected=preview_intake(*data);actual=json.loads(run(NODE+['preview',*files]));checks(expected);checks(actual)
            for report in (expected,actual):
                b=report['basis'];require([b['archiveSha256'],b['routingPlanSha256'],b['connectedPlanSha256'],report['intakePlanSha256']]==[digest(v) for v in data],'Exact four-file identity')
            numeric+=compare(expected,actual);positives.append(name)
            require(all(f.read_bytes()==raw for f,raw in zip(files,data)),'Positive case altered source input')
            return expected
        example=positive('analytic-split-repeat-year',original,oracle)
        daily=deepcopy(template);daily.update(annualization='DESIGN_DAY_ONLY',repeatAssumption=None);daily['destinations'][0]['capacityWetTonnesPerDay']=None
        def check_daily(v):
            require(v['annual'] is None and all(d['annual'] is None for d in v['destinations']),'Daily result contains annual estimate')
            require(v['destinations'][0]['capacityStatus']=='NOT_DECLARED','Missing capacity must remain missing');near(v['destinations'][0]['daily']['wetMass'],2.5)
        positive('daily-only-unknown-capacity',(a,r,c,shared.json_bytes(daily)),check_daily)
        boundary=deepcopy(template);boundary['destinations'][0]['capacityWetTonnesPerDay']=2.5
        positive('exact-declared-capacity',(a,r,c,shared.json_bytes(boundary)),oracle)
        def repack(share,days=365,stream='municipal.generated'):
            # Python writes a real V5 archive; TS independently reads and replays it.
            d=material.inspect_archive(a)['document'];d['physical']['load'].update(share=share,stream=stream)
            d['transport']['operations']['engineering']['project']['parameters']['daysInYear']['value']=days
            aa=material.pack_project(d);rp=shared.read_json(r);rp['basis']=inspect_routing(aa)['basis'];rr=shared.json_bytes(rp)
            cp=shared.read_json(c);cp['basis']=inspect_connected(aa,rr)['basis'];cc=shared.json_bytes(cp)
            pp=deepcopy(template);pp['basis']=inspect_intake(aa,rr,cc)['basis'];pp['repeatAssumption']='Synthetic repeat of the selected design day for its explicitly represented days.'
            return aa,rr,cc,shared.json_bytes(pp)
        def check_selection(v,selected,outside,days,stream):
            near(v['closure']['selected']['wetMass'],selected);near(v['closure']['selected']['waterMass'],selected*.32);near(v['closure']['outsideSelectionWetMass'],outside);near(v['closure']['availableSourceWetMass'],selected+outside)
            near(v['annual']['selected']['wetMass'],selected*days);near(v['annual']['outsideSelectionWetMass'],outside*days)
            require(v['basis']['sourceStream']==stream and v['annual']['days']==days and v['application']=='NOT_APPLIED','Selected source and time basis')
        positive('partial-selection-366-days',repack(.5,366),lambda v:check_selection(v,50,50,366,'municipal.generated'))
        positive('zero-selected-source',repack(0),lambda v:check_selection(v,0,100,365,'municipal.generated'))
        positive('direct-landfill-half-not-generated',repack(.5,365,'municipal.directLandfill'),lambda v:check_selection(v,20,20,365,'municipal.directLandfill'))
        # Two alternative worlds may be compared, never added as available material.
        cp=shared.read_json(c);cp['facilities'][1]['stages'][0]['capacityTonnesPerHour']=2.9;alternative=shared.json_bytes(cp)
        alt=deepcopy(template);alt['basis']=inspect_intake(a,r,alternative)['basis'];alt['destinations'][0]['capacityWetTonnesPerDay']=None;alt['destinations'][1]['capacityWetTonnesPerDay']=None;alt['destinations'][3]['capacityWetTonnesPerDay']=50
        def check_alternative(v):
            near(v['closure']['selected']['wetMass'],100);near(v['destinations'][3]['daily']['wetMass'],44);near(v['destinations'][2]['daily']['wetMass'],0);near(v['destinations'][0]['daily']['wetMass'],5);near(v['destinations'][1]['daily']['wetMass'],5)
            require(v['basis']['connectedPlanSha256']!=hashes[2],'Alternative is not the baseline')
        positive('polishing-capacity-alternative',(a,r,alternative,shared.json_bytes(alt)),check_alternative)

        for cli in (NODE,PYTHON):
            report=folder/'inspection.json';run(cli+['inspect',*FIXTURES[:3],'--out',report]);numeric+=compare(inspect_intake(a,r,c),json.loads(report.read_bytes()));report.unlink();cli_checks+=1
            report=folder/'example.json';run(cli+['preview',*FIXTURES,'--out',report]);oracle(json.loads(report.read_bytes()));before=report.read_bytes();cli_checks+=1
            run(cli+['preview',*FIXTURES,'--out',report],False);require(before==report.read_bytes(),'Output overwritten');report.unlink();cli_checks+=1
            run(cli+['preview',*FIXTURES,'--out',FIXTURES[3]],False);require(FIXTURES[3].read_bytes()==p,'Input overwritten');cli_checks+=1
        def refuse(name, data):
            nonlocal cli_checks
            paths=[]
            for i,raw in enumerate(data):
                f=folder/f'bad-{name}-{i}.json';write_new(f,raw);paths.append(f)
            try:
                preview_intake(*data)
            except (ValueError,OverflowError,TypeError,KeyError):
                pass
            else:
                raise RuntimeError('Python accepted invalid intake: '+name)
            output=folder/'rejected.json';run(NODE+['preview',*paths,'--out',output],False);require(not output.exists(),'Rejected JS plan wrote a report')
            if name in ('overlapping-demand','stale-connected-bytes','duplicate-key','corrupt-archive'):
                run(PYTHON+['preview',*paths,'--out',output],False);require(not output.exists(),'Rejected Python plan wrote a report');cli_checks+=1
            rejections.append(name)
        def split(p):
            row=next(x for x in p['allocations'] if x['linkIndex']==7)
            for s in row['shares']:s['partsPerMillion']=800000
        edits={
            'overlapping-demand':split,
            'missing-remainder':lambda p:p['allocations'][0]['shares'][0].update(partsPerMillion=999999),
            'duplicate-terminal':lambda p:p['allocations'].__setitem__(1,deepcopy(p['allocations'][0])),
            'missing-zero-terminal':lambda p:p['allocations'].pop(3),
            'internal-facility-link':lambda p:p['allocations'][0].update(linkIndex=0),
            'duplicate-destination-share':lambda p:p['allocations'][5]['shares'][1].update(destinationId='digester'),
            'unknown-destination':lambda p:p['allocations'][0]['shares'][0].update(destinationId='missing'),
            'fractional-ppm':lambda p:p['allocations'][0]['shares'][0].update(partsPerMillion=999999.5),
            'boolean-ppm':lambda p:p['allocations'][0]['shares'][0].update(partsPerMillion=True),
            'zero-ppm':lambda p:p['allocations'][0]['shares'][0].update(partsPerMillion=0),
            'capacity-exceeded':lambda p:p['destinations'][0].update(capacityWetTonnesPerDay=2.49),
            'zero-capacity':lambda p:p['destinations'][0].update(capacityWetTonnesPerDay=0),
            'negative-capacity':lambda p:p['destinations'][0].update(capacityWetTonnesPerDay=-1),
            'capacity-on-boundary':lambda p:p['destinations'][4].update(capacityWetTonnesPerDay=100),
            'missing-repeat-assumption':lambda p:p.update(repeatAssumption=None),
            'daily-with-repeat-assumption':lambda p:p.update(annualization='DESIGN_DAY_ONLY'),
            'wrong-year':lambda p:p['basis'].update(designYear=2028),
            'wrong-period':lambda p:p['basis'].update(representedDays=366),
            'wrong-unit':lambda p:p['basis'].update(unit='kg/day'),
            'fabricated-vector':lambda p:p['allocations'][0].update(vector=dict(wetMass=1000)),
            'blank-provenance':lambda p:p['destinations'][0]['provenance'].update(citation='\u0085\ufeff'),
            'duplicate-destination':lambda p:p['destinations'][1].update(id=p['destinations'][0]['id']),
            'unused-destination':lambda p:p['destinations'].append(dict(p['destinations'][0],id='unused')),
            'foreign-source':lambda p:p['basis'].update(sourceStream='municipal.directLandfill'),
        }
        for name,edit in edits.items():
            bad=deepcopy(template);edit(bad);refuse(name,(a,r,c,shared.json_bytes(bad)))
        refuse('stale-connected-bytes',(a,r,c+b'\n',p));refuse('stale-routing-bytes',(a,r+b'\n',c,p))
        refuse('duplicate-key',(a,r,c,b'{"schema":"a","schema":"b"}'))
        refuse('numeric-underflow',(a,r,c,b'{"x":1e-999}'));refuse('nonfinite',(a,r,c,b'{"x":1e999}'))
        refuse('oversized-plan',(a,r,c,b' '*(512*1024+1)))
        damaged=bytearray(a);damaged[100]^=1;refuse('corrupt-archive',(bytes(damaged),r,c,p))
    require([digest(x.read_bytes()) for x in FIXTURES]==hashes,'Committed fixture mutated')
    data=shared.json_bytes(example);write_new(example_out,data)
    return dict(validCases=len(positives),validCaseNames=positives,rejections=len(rejections),rejectionNames=rejections,cliChecks=cli_checks,numericFields=numeric,fixtureSha256=dict(zip((x.name for x in FIXTURES),hashes)),exampleSha256=digest(data),analyticOracle='PASS',inputPreservation='PASS')


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--out',required=True,type=Path);parser.add_argument('--example-out',required=True,type=Path);args=parser.parse_args()
    paths=[args.out.resolve(),args.example_out.resolve()];require(len(set(paths))==2 and all(not x.is_relative_to(ROOT) and not x.exists() and x.parent.is_dir() for x in paths),'Evidence outputs must be distinct new files outside the repository')
    commit,tree=clean_source_identity();result=verify(paths[1]);require(clean_source_identity()==(commit,tree),'Source changed during intake verification')
    report=dict(status='PASS',scope='PROJECT_BOUND_TERMINAL_INTAKE_PARITY',commit=commit,tree=tree,externalAcceptance='NOT_ESTABLISHED',**result)
    write_new(paths[0],(json.dumps(report,sort_keys=True,indent=2,allow_nan=False)+'\n').encode());print(json.dumps(report))

if __name__=='__main__':
    main()
