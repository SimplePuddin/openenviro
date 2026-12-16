"""Bounded biological process alternatives on an issued annual residual inventory.

One plan and one component, before landfill decay, represented-day average.
The existing SDK models compute. No cost, avoided emission or landfill credit.
"""
from pathlib import Path
from math import fsum
from copy import deepcopy
from dataclasses import asdict
import re
from bounds import fields, need, num, near, sha, encode, parse
from openenviro.anaerobic_digestion import calculate_anaerobic_digestion, INPUT_KEYS
from openenviro.compost_facility import (calculate_compost_facility, CompostFacilityInput,
                                        WindrowGeometryInput)
from bridge import digest

MAX_PROCESS_RECORD=2*1024*1024
COMPOST_KEYS='loss productMoisture bulkDensity activeDays curingDays volumeReduction supportFraction baseWidth topWidth height length aisleWidth endClearance'
AD_EXTRA='volatileFractionOfSolids degradableFractionOfVs conversionFraction C H O N S addedWaterKgPerKgWet heatLossKwhPerT auxElectricKwhPerT'
AD_ENGINE_KEYS=set(INPUT_KEYS)-{'feeds','source','addedWaterKgPerDay','heatLossKwhPerDay','auxElectricKwhPerDay'}
AD_KEYS=set(AD_EXTRA.split())|AD_ENGINE_KEYS
LIMITS=[
    'Single component and route, separate counterfactual for every represented year; not a simultaneous allocation.',
    'Capacity is declared effective wet t/day; average daily flow over the archive represented days. No peak, storage or startup model.',
    'No verified compost marketability, digestate outlet, wastewater treatment, permit or complete emissions inventory.',
    'The original cost, storage, gas and climate results remain unchanged. No diversion or energy credit is taken.',
    'Thermal screening needs separate LHV, chlorine/ash and declared product/fate data not present in this material contract.',
]


def examples():
    """Explicitly optional, synthetic settings; not inferred from any material."""
    return {
        'compost':dict(loss=.3,productMoisture=.4,bulkDensity=.55,activeDays=30,curingDays=30,
                       volumeReduction=.4,supportFraction=.3,baseWidth=4.5,topWidth=1.5,height=2,length=50,aisleWidth=3,endClearance=6),
        'ad':dict(volatileFractionOfSolids=.8,degradableFractionOfVs=.5,conversionFraction=.7,
                  C=.49,H=.07,O=.4,N=.035,S=.005,addedWaterKgPerKgWet=.2,heatLossKwhPerT=10,auxElectricKwhPerT=12,
                  slurryDensityKgPerM3=1000,minHrtDays=25,maxOlrKgVsPerM3Day=3,workingVolumeFraction=.8,
                  regime='MESOPHILIC',inletTempC=20,reactorTempC=35,slurryHeatCapacityKjPerKgK=4.18,
                  gasCaptureFraction=.95,chpFractionOfCaptured=.85,flareFractionOfCaptured=.15,
                  chpDestructionFraction=.98,flareDestructionFraction=.99,methaneLhvKwhPerNm3=9.97,
                  chpElectricEfficiency=.35,chpHeatEfficiency=.4,ammoniaRetainedFraction=.9,sulfideRetainedFraction=.8,
                  cakeSolidsFraction=.8,cakeWaterFraction=.2,cakeSolutesFraction=.2)}


def validate(q,ack=True):
    fields(q,'plan material technology fraction capacityTDay source settings acknowledged')
    need(type(q['plan']) is str and re.fullmatch('[0-9a-f]{64}',q['plan']),'Select an issued plan')
    need(type(q['material']) is str and re.fullmatch('[A-Za-z][A-Za-z0-9_]{0,20}',q['material']),'Select a material')
    need(q['technology'] in ('compost','ad'),'Choose compost or AD; thermal input data are not available in this contract')
    num(q['fraction'],1e-8,1,'routing fraction');num(q['capacityTDay'],1e-8,1e6,'capacity wet t/day')
    note=q['source']
    need(type(note) is str and 0<len(note.strip())<=500 and len(note)<=500 and all(32<=ord(c)!=127 and not 0xd800<=ord(c)<=0xdfff for c in note),'Explicit assumption source required')
    need(not re.search(r'(?i)(?:sk-|gh[pousr]_)[a-z0-9_-]{12,}|bearer\s+\S+|private key|(?:api[_ -]?key|password|secret|access[_ -]?token)\s*[:=]',note),'Credential-like source text refused')
    need(type(q['acknowledged']) is bool and (q['acknowledged'] or not ack),'Explicit process acknowledgement required')
    s=q['settings'];need(type(s) is dict,'Settings object required')
    if q['technology']=='compost':
        fields(s,COMPOST_KEYS)
        for k in ('loss','volumeReduction','supportFraction'):num(s[k],0,1,k)
        num(s['productMoisture'],0,.99,'product moisture');num(s['bulkDensity'],.001,10,'bulk density')
        num(s['activeDays'],.01,365,'active days');num(s['curingDays'],0,365,'curing days')
        for k in ('baseWidth','height','length'):num(s[k],.01,1000,k)
        for k in ('topWidth','aisleWidth','endClearance'):num(s[k],0,1000,k)
    else:
        need(set(s)==AD_KEYS,'Explicit AD settings required')
        for k in AD_KEYS-{'regime'}:num(s[k],0,1e6,k)
        for k in AD_EXTRA.split()[:8]:num(s[k],0,1,k)
        num(s['addedWaterKgPerKgWet'],0,10,'added water per wet kg')
        num(s['heatLossKwhPerT'],0,10000,'heat loss per wet t');num(s['auxElectricKwhPerT'],0,10000,'aux electricity per wet t')
        need(s['regime'] in ('MESOPHILIC','THERMOPHILIC'),'AD regime')
    return q


def selection(parent,q):
    plans=[p for p in parent['plans'] if p['id']==q['plan']]
    materials=[m for m in parent['files']['site.json']['materials'] if m['id']==q['material']]
    need(len(plans)==len(materials)==1,'Unknown plan or material')
    return plans[0],materials[0]


def source(parent,b,q):
    p,m=selection(parent,q)
    from openenviro import anaerobic_digestion,compost_facility
    return dict(studyBinding=parent['binding'],profileSha256=b['profileSha256'],archiveSha256=b['archiveSha256'],
        reviewSha256=b['reviewSha256'],project=b['project'],revision=b['revision'],plan=p['id'],planPreview=p['preview'],
        material=m['id'],siteSha256=sha(parent['files']['site.json']),algorithm='oe-biological-review/1',
        code={Path(f).name:digest(Path(f).read_bytes()) for f in (__file__,anaerobic_digestion.__file__,compost_facility.__file__)})


def inventory(parent,p,m):
    site=parent['files']['site.json'];physical=p['physical'];material=physical['residueTonnes'][m['id']]
    # Independent one-target mechanical-routing oracle. Reject an unexpected future
    # process model rather than inferring its component-level outlet allocation.
    need(all(f['process'] in ('direct','mechanical') and f['other']==0 for f in parent['files']['network.json']['network']['options']),'Unsupported upstream process')
    for y,r,a,available in zip(parent['years'],physical['annual'],p['audit']['annual'],material,strict=True):
        near(y['annual'],a['inletT'],'source inlet');near(y['days']*y['daily'],y['annual'],'annual basis')
        near(a['stored'],r['wetT'],'source stored');near(a['product']+a['stored'],a['inletT'],'source wet balance')
        expected=y['annual']*m['share']-(a['product'] if site['target']==m['id'] else 0)
        num(available);near(available,expected,'component residue',1e-6)
        near(fsum(physical['residueTonnes'][k][y['year']-parent['years'][0]['year']] for k in physical['residueTonnes']),r['wetT'],'all residual components',1e-6)
        yield y,available,r['wetT']


def compost(m,s,daily,days):
    need(s['loss']<=m['bioDry'],'Compost solids loss exceeds routed biodegradable dry inventory')
    g=WindrowGeometryInput(base_width=s['baseWidth'],top_width=s['topWidth'],height=s['height'],length=s['length'],aisle_width=s['aisleWidth'],end_clearance=s['endClearance'])
    f=calculate_compost_facility(CompostFacilityInput(conditioned_wet_mass=daily,initial_moisture_fraction=m['moisture'],
        dry_solids_loss_fraction=s['loss'],product_moisture_fraction=s['productMoisture'],bulk_density=s['bulkDensity'],
        active_days=s['activeDays'],curing_days=s['curingDays'],volume_reduction_fraction=s['volumeReduction'],support_area_fraction=s['supportFraction'],geometry=g))
    a=f.product;near(a.total_input,a.total_output,'compost apparent mass')
    near(a.initial_dry_solids,daily*(1-m['moisture']),'compost feed dry')
    near(a.apparent_dry_solids_loss+a.remaining_dry_solids,a.initial_dry_solids,'compost dry split')
    return dict(addedWaterT=a.net_water_addition*days,wetProductT=a.gross_wet_product*days,
        productDryT=a.remaining_dry_solids*days,apparentDryLossT=a.apparent_dry_solids_loss*days,
        apparentWaterRemovalT=a.apparent_water_removal*days,areaM2=f.total_area,windrows=f.total_windrows)


def ad(m,s,daily,days,note):
    eligible=s['volatileFractionOfSolids']*s['degradableFractionOfVs'];need(eligible<=m['bioDry']+1e-12,'AD eligible VS exceeds routed biodegradable dry inventory')
    for i,e in enumerate('CHONS'):
        need(eligible*s[e]<=m['elements'][i]+1e-12,'AD substrate exceeds routed element inventory: '+e)
    provenance=dict(kind='SYNTHETIC',citation=note)
    feed=dict(id=m['id'],wetKgPerDay=daily*1000,totalSolidsFraction=1-m['moisture'],
        **{k:s[k] for k in ('volatileFractionOfSolids','degradableFractionOfVs','conversionFraction')},
        substrate={e:s[e] for e in 'CHONS'},source=provenance)
    a=calculate_anaerobic_digestion(dict(**{k:s[k] for k in AD_ENGINE_KEYS},feeds=[feed],source=provenance,
        addedWaterKgPerDay=daily*1000*s['addedWaterKgPerKgWet'],heatLossKwhPerDay=daily*s['heatLossKwhPerT'],
        auxElectricKwhPerDay=daily*s['auxElectricKwhPerT']))
    g=a['gas'];d=a['digestate'];e=a['energy'];t=a['feedTotals'];mgt=a['methaneManagement'];scale=days/1000
    near(t['slurryKgPerDay'],d['wetKgPerDay']+g['methaneKgPerDay']+g['carbonDioxideKgPerDay']+d['separateAmmoniaEquivalentKgPerDay']+d['separateSulfideEquivalentKgPerDay'],'AD mass',1e-5)
    near(d['wetKgPerDay'],d['cake']['wetKgPerDay']+d['liquid']['wetKgPerDay'],'AD digestate',1e-5)
    return dict(addedWaterT=t['addedWaterKgPerDay']*scale,convertedVsT=t['convertedVsKgPerDay']*scale,
        methaneT=g['methaneKgPerDay']*scale,carbonDioxideT=g['carbonDioxideKgPerDay']*scale,
        ammoniaSideT=d['separateAmmoniaEquivalentKgPerDay']*scale,sulfideSideT=d['separateSulfideEquivalentKgPerDay']*scale,
        cakeT=d['cake']['wetKgPerDay']*scale,liquidT=d['liquid']['wetKgPerDay']*scale,
        methaneNm3=g['methaneNm3PerDay']*days,methaneEmittedT=mgt['emittedKgPerDay']*scale,
        otherCapturedNm3=mgt['otherCapturedNm3PerDay']*days,netElectricKWh=e['netElectricKwhPerDay']*days,
        netHeatKWh=e['netHeatKwhPerDay']*days,reactorM3=a['reactor']['grossVolumeM3'],warnings=a['warnings'])


def evaluate(parent,b,q):
    validate(q);p,m=selection(parent,q);s=q['settings'];rows=[]
    for y,available,stored in inventory(parent,p,m):
        days=y['days'];requested=available*q['fraction'];processed=min(requested,q['capacityTDay']*days)
        daily=processed/days
        r=dict(year=y['year'],days=days,availableT=available,requestedT=requested,processedT=processed,
            capacityBypassT=requested-processed,unselectedT=available-requested,otherResidueT=stored-available,
            residualOutsideProcessT=stored-processed,feedDryT=processed*(1-m['moisture']),feedWaterT=processed*m['moisture'])
        near(r['availableT'],r['processedT']+r['capacityBypassT']+r['unselectedT'],'exclusive component allocation')
        near(stored,r['processedT']+r['residualOutsideProcessT'],'exclusive storage counterfactual')
        output=compost(m,s,daily,days) if q['technology']=='compost' else ad(m,s,daily,days,q['source'])
        r.update(output);rows.append(r)
        exits=(r['wetProductT']+r['apparentDryLossT']+r['apparentWaterRemovalT'] if q['technology']=='compost' else
               fsum(r[k] for k in ('methaneT','carbonDioxideT','ammoniaSideT','sulfideSideT','cakeT','liquidT')))
        near(processed+r['addedWaterT'],exits,'process boundary closure',1e-5)
    need(rows and any(r['processedT']>0 for r in rows),'Selected component has no available feed')
    totals={k:fsum(r[k] for r in rows) for k in rows[0] if k not in ('year','days','areaM2','windrows','reactorM3','warnings')}
    peak={k:max(r[k] for r in rows) for k in ('areaM2','windrows','reactorM3') if k in rows[0]}
    record=dict(schema='oe-science-biological/1',source=source(parent,b,q),query=deepcopy(q),
        result=dict(status='SCREENING',basis='REPRESENTED_DAY_AVERAGE_PRE_DECAY',annual=rows,totals=totals,peak=peak,
        limitations=LIMITS,scientificAcceptance='NOT_ASSERTED',baselineChanged=False,projectWritten=False))
    record['sha256']=sha(record);need(len(encode(record))<=MAX_PROCESS_RECORD,'Process record size');return record


def restore(raw,parent,b):
    r=parse(raw,MAX_PROCESS_RECORD);fields(r,'schema source query result sha256')
    need(r['schema']=='oe-science-biological/1' and r['sha256']==sha({k:v for k,v in r.items() if k!='sha256'}),'Process record checksum mismatch')
    q=validate(r['query']);need(isinstance(r['source'],dict) and r['source'].get('studyBinding')==parent['binding'],'Process record belongs to a different study, plan or algorithm')
    need(r['source']==source(parent,b,q),'Process record belongs to a different study, plan or algorithm')
    return {**q,'acknowledged':False}
