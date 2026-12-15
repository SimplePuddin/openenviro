"""Scientific Intelligence over current shared-city V1 archives; no live write path.

The scientific assumptions are explicitly synthetic. Only generated wet feed is
reused from the archive, never its old allocation as additional feed.
"""
import base64
from hashlib import sha256
from math import fsum
from pathlib import Path
import re
import sys
from bounds import HERE, ROOT, node, need, near, sha, read, encode, integer
from openenviro.checked_waste import project_checked_landfill_schedule
from physical import chain
from assessment import Study, reconcile, METRICS
from planning import sweep, compact
from risk import screen
import scipy
import numpy

INPUTS=('network.json','site.json','shocks.json')
MAX_ARCHIVE=1048576
LIMITATIONS=['Synthetic facility, price, material and geographic assumptions; not field calibration',
             'Counterfactual allocation of generated wet waste; current city allocations remain unchanged',
             'Partial climate inventory; published LandGEM reference discrepancy remains open',
             'No AD, compost, incineration or final recycling verification; no complete LCA',
             'Post-closure methane tracked; post-closure water and power revenue excluded',
             'Finite unweighted stress scenarios; no probabilities', 'No project mutation or design certification']


def versions():
    paths=sorted([*HERE.glob('*.py'),*HERE.glob('*.mjs')])
    return dict(scipy=scipy.__version__,numpy=numpy.__version__,python=sys.version.split()[0],
        algorithms='oe-science-city-v1/1',code={p.name:sha256(p.read_bytes()).hexdigest()
        for p in paths if not p.name.startswith('test_')})


def example_context():
    return node('city.mjs',dict(mode='example',parameters=read(HERE/'brief.json')['confirmed']))


def archive_context(raw):
    need(type(raw) is bytes and 22<=len(raw)<=MAX_ARCHIVE,'V1 archive byte limit')
    ctx=node('city.mjs',raw)
    need(ctx['archiveSha256']==sha256(raw).hexdigest(),'archive transport identity')
    ctx['archive']=base64.b64encode(raw).decode('ascii')
    return ctx


def input_files(folder):
    return {k:read(Path(folder)/k) for k in INPUTS}


def projection(ctx):
    need(ctx['status']=='READY' and ctx['scope']=='READ_ONLY_V1_GENERATED_WASTE','archive replay')
    raw=base64.b64decode(ctx['archive'],validate=True)
    need(sha256(raw).hexdigest()==ctx['archiveSha256'],'archive identity')
    p=ctx['document']['parameters']
    args={re.sub('[A-Z]',lambda x:'_'+x[0].lower(),k):v['value'] for k,v in p.items() if k!='designYear'}
    rows=project_checked_landfill_schedule(**args).rows
    need(1<=len(rows)<=50,'service horizon')
    years=[]
    for row,js in zip(rows,ctx['rows'],strict=True):
        need(row.year==js['year'] and js['daysInYear']==args['days_in_year'],'year mismatch')
        for a,b in [('daily_generated','dailyGenerated'),('annual_generated','annualGenerated'),
                    ('annual_landfill','annualLandfill'),('annual_recycled','annualRecycled'),
                    ('annual_compost_retained','annualCompostRetained')]:
            near(getattr(row,a),js[b],'independent city '+a)
        near(js['annualGenerated'],js['annualLandfill']+js['annualRecycled']+js['annualCompostRetained'],'original city closure')
        years.append(dict(year=row.year,days=js['daysInYear'],daily=js['dailyGenerated'],annual=js['annualGenerated']))
    return years


def evaluate(files, *, archive=None, example=False, steps=6):
    need((archive is None)==example,'select exactly one explicit archive or example')
    need(set(files)==set(INPUTS),'three explicit science input files required')
    integer(steps,1,6)
    # Never send the source or assumptions to an external service.
    need(not re.search(rb'(?i)(?:sk-|gh[pousr]_)[a-z0-9_-]{12,}|bearer\s+\S+|private key|(?:api[_ -]?key|password|secret|access[_ -]?token)\s*["\x27]?\s*[:=]',encode(files)), 'credential-like data in study')
    ctx=example_context() if example else archive_context(archive)
    years=projection(ctx)
    spec,site=files['network.json'],files['site.json']
    need(spec['network']['provenance']['kind']==site['kind']=='synthetic','facility assumptions must be explicitly synthetic')
    need(1<=len(spec['network']['loads'])<=8 and 1<=len(spec['network']['options'])<=8 and 1<=len(files['shocks.json'])<=10,'interactive study size')
    st=Study(spec,site,years)
    doc=ctx['document']
    brief=dict(schema='oe-science-archive-brief/1',text='Explicit synthetic screening of generated waste from the V1 project archive. Existing city allocation is not applied to this counterfactual.',id=doc['id'],origin='synthetic-facilities',confirmed={k:v['value'] for k,v in doc['parameters'].items()},goals=['npc','climate'],steps=steps)
    inputs={**files,'brief.json':brief}
    source=dict(project=doc['id'],revision=doc['revision'],point=ctx['documentSha256'],archiveSha256=ctx['archiveSha256'],run=ctx['run'],study=st.source,inputs={k:sha(v) for k,v in inputs.items()},versions=versions())
    binding=sha(source)
    batch=sweep(st,'npc','climate',steps=steps)
    runs=[compact(r) for r in batch['runs']]
    if batch['status']!='SAMPLED':
        return dict(schema='oe-science-result/1',status='BLOCKED',source=source,binding=binding,optimization=runs,projectWritten=False,limitations=LIMITATIONS)
    plans=[]
    for r in batch['frontier']:
        p=r['plan']
        physical=chain(site,st.n,st.geo,years,p['flows'],sha([binding,p['id']]))
        reconcile(st,p['audit'],physical)
        content=dict(**p,physical=physical)
        plans.append(dict(**content,preview=sha([binding,content])))
    need(plans,'empty frontier')
    risk=screen(st,plans,files['shocks.json'])
    # An unresolved stress case is explicit; a complete base frontier is still inspectable.
    ref=plans[0]['audit']['metrics']
    changes=[dict(id=p['id'],delta={k:v-ref[k] for k,v in p['audit']['metrics'].items()}) for p in plans]
    tasks=[]
    def receipt(tool,parents,value):
        parent=[tasks[i]['digest'] for i in parents]; output=sha(value)
        tasks.append(dict(tool=tool,parents=parent,output=output,digest=sha([binding,tool,parent,output])))
    # The current archive replay and independent Python schedule replace the old PM intake.
    ctx['first']={'scope':'V1_ARCHIVE_REPLAY','archiveSha256':ctx['archiveSha256'],'documentSha256':ctx['documentSha256']}
    receipt('current V1 archive + checked TS kernel',[],[ctx['first'],ctx['rows']])
    receipt('Python.checked_waste',[0],years)
    receipt('GIS + scipy.milp + cash/LCI',[1],runs)
    receipt('MRF + transfer + storage + gas + CHP + E01 + ownership',[2],plans)
    receipt('fixed-build recourse + regret',[2,3],risk)
    receipt('compare',[3,4],changes)
    result=dict(schema='oe-science-result/1',status='PREVIEW',source=source,binding=binding,files=inputs,
        context=ctx,years=years,optimization=runs,plans=plans,changes=changes,risk=risk,tasks=tasks,
        geographic=st.features,units=METRICS,limitations=LIMITATIONS,projectWritten=False)
    need(len(encode(result))<=16*1024*1024,'study output exceeds limit')
    return result
