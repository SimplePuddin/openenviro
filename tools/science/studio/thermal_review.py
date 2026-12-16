"""Source-bound one-component annual WtE alternative using the existing SDK.

No auxiliary fuel, temperature design, disposal capacity, compliance or credits.
Declared solid destinations do not imply acceptance by a receiving facility.
"""
from copy import deepcopy
from math import fsum
from pathlib import Path
import re
from bounds import fields, need, num, near, sha, encode, parse
from bridge import digest
from process_review import inventory, selection, MAX_PROCESS_RECORD
from openenviro import waste_to_energy

KEYS = ('dryLhvMjPerKg ashDryFraction fossilCarbonFraction minimumWasteLhvMjPerKg excessAirRatio '
        'boilerEfficiency electricFractionOfRecovered heatFractionOfRecovered heatUtilizationFraction '
        'auxElectricKwhPerT flyAshFraction flyAshCaptureFraction calciumHydroxideKgPerT hclCaptureFraction so2CaptureFraction '
        'bottomTreatmentFraction bottomDisposalFraction apcTreatmentFraction apcDisposalFraction')
LIMITS = [
    'Single residual component, separate counterfactual; represented-day mean capacity. No joint allocation.',
    'Dry CHONSCl and moisture are locked to the issued material; the ash remainder must be explicitly declared and close to unity. LHV and fossil carbon are separate synthetic assumptions.',
    'Complete oxidation screening only. No auxiliary fuel, actual combustion stability, equipment sizing, emissions compliance or hazardous waste classification.',
    'Solid fates are declared treatment/disposal intentions, not accepted destinations, recovered products or verified disposal capacity. The balance stays unresolved.',
    'The original cost, storage, gas and climate results stay unchanged. No diversion, recovery, energy or emissions credit.',
    'Pyrolysis and gasification need separately declared product yields, composition and energy; not inferred here.'
]


def example():
    # Optional teaching assumptions for the Food component of the public fixture only.
    return dict(dryLhvMjPerKg=20,ashDryFraction=.11,fossilCarbonFraction=0,minimumWasteLhvMjPerKg=6,
        excessAirRatio=1.6,boilerEfficiency=.8,electricFractionOfRecovered=.3,heatFractionOfRecovered=.4,
        heatUtilizationFraction=.5,auxElectricKwhPerT=20,flyAshFraction=.2,flyAshCaptureFraction=.99,
        calciumHydroxideKgPerT=3,hclCaptureFraction=.9,so2CaptureFraction=.8,
        bottomTreatmentFraction=.6,bottomDisposalFraction=.25,apcTreatmentFraction=.1,apcDisposalFraction=.7)


def validate(q,ack=True):
    fields(q,'plan material technology fraction capacityTDay source settings acknowledged')
    need(type(q['plan']) is str and re.fullmatch('[0-9a-f]{64}',q['plan']),'Select an issued plan')
    need(type(q['material']) is str and re.fullmatch('[A-Za-z][A-Za-z0-9_]{0,20}',q['material']),'Select a material')
    need(q['technology']=='wte','Choose WtE')
    num(q['fraction'],1e-8,1,'routing fraction');num(q['capacityTDay'],1e-8,1e6,'effective capacity wet t/day')
    note=q['source']
    need(type(note) is str and 0<len(note.strip())<=500 and len(note)<=500 and all(32<=ord(c)!=127 and not 0xd800<=ord(c)<=0xdfff for c in note),'Explicit assumption source required')
    need(not re.search(r'(?i)(?:sk-|gh[pousr]_)[a-z0-9_-]{12,}|bearer\s+\S+|private key|(?:api[_ -]?key|password|secret|access[_ -]?token)\s*[:=]',note),'Credential-like source text refused')
    need(type(q['acknowledged']) is bool and (q['acknowledged'] or not ack),'Explicit process acknowledgement required')
    s=q['settings'];fields(s,KEYS)
    for k in KEYS.split():
        lo,hi=(0,150) if k in ('dryLhvMjPerKg','minimumWasteLhvMjPerKg') else (1,5) if k=='excessAirRatio' else (0,10000) if k in ('auxElectricKwhPerT','calciumHydroxideKgPerT') else (0,1)
        num(s[k],lo,hi,k)
    for a,b in [('bottomTreatmentFraction','bottomDisposalFraction'),('apcTreatmentFraction','apcDisposalFraction'),('electricFractionOfRecovered','heatFractionOfRecovered')]:
        need(s[a]+s[b]<=1,'Declared fractions exceed unity: '+a+' / '+b)
    return q


def source(parent,b,q):
    from process_review import __file__ as inventory_code
    p,m=selection(parent,q)
    return dict(studyBinding=parent['binding'],profileSha256=b['profileSha256'],archiveSha256=b['archiveSha256'],
        reviewSha256=b['reviewSha256'],project=b['project'],revision=b['revision'],plan=p['id'],planPreview=p['preview'],
        material=m['id'],siteSha256=sha(parent['files']['site.json']),algorithm='oe-thermal-wte-review/1',
        code={Path(f).name:digest(Path(f).read_bytes()) for f in (__file__,inventory_code,waste_to_energy.__file__)})


def evaluate(parent,b,q):
    validate(q);p,m=selection(parent,q);s=q['settings'];rows=[]
    dry=dict(zip('CHONS',m['elements'][:5],strict=True),Cl=m['elements'][5],ash=s['ashDryFraction'])
    near(fsum(dry.values()),1,'Declared dry CHONSCl + ash',1e-10,0)
    provenance=dict(kind='SYNTHETIC',citation=q['source'])
    for y,available,stored in inventory(parent,p,m):
        days=y['days'];requested=available*q['fraction'];processed=min(requested,q['capacityTDay']*days);daily=processed/days
        feed=dict(id=m['id'],wetKgPerDay=requested*1000/days,moistureFraction=m['moisture'],dry=dry,
                  fossilCarbonFraction=s['fossilCarbonFraction'],heatingValue=dict(basis='DRY_LHV',mjPerKg=s['dryLhvMjPerKg']),source=provenance)
        op=dict(feeds=[feed],auxiliaryFuel=None,capacityKgPerHour=q['capacityTDay']*1000/24,scheduledHoursPerDay=24,availabilityFraction=1,
                auxElectricKwhPerDay=daily*s['auxElectricKwhPerT'],calciumHydroxideKgPerDay=daily*s['calciumHydroxideKgPerT'],source=provenance)
        op.update({k:s[k] for k in ('minimumWasteLhvMjPerKg','excessAirRatio','boilerEfficiency','electricFractionOfRecovered','heatFractionOfRecovered','heatUtilizationFraction','flyAshFraction','flyAshCaptureFraction','hclCaptureFraction','so2CaptureFraction')})
        a=waste_to_energy.calculate_waste_to_energy(op); t=a['throughput'];c=a['combustion'];cl=a['cleaning'];e=a['energy'];scale=days/1000
        if processed>0:need(e['thresholdStatus']=='MEETS_DECLARED_MINIMUM' and e['wasteLhvMjPerKgAsReceived']>0,'Wet LHV below declared minimum or nonpositive; auxiliary fuel not modeled')
        near(t['processedWetKgPerDay']*scale,processed,'WtE throughput',1e-5)
        r=dict(year=y['year'],days=days,availableT=available,requestedT=requested,processedT=processed,capacityBypassT=requested-processed,
            unselectedT=available-requested,otherResidueT=stored-available,residualOutsideProcessT=stored-processed,
            feedDryT=processed*(1-m['moisture']),feedWaterT=processed*m['moisture'],
            airT=c['dryAirKgPerDay']*scale,reagentT=daily*s['calciumHydroxideKgPerT']*scale,
            bottomAshT=cl['bottomAshKgPerDay']*scale,apcResidueT=cl['dryCleaningResidueKgPerDay']*scale,
            stackGasT=cl['stackGasKgPerDay']*scale,stackDustT=cl['stackDustKgPerDay']*scale,
            fossilCo2T=c['fossilCo2KgPerDay']*scale,biogenicCo2T=c['biogenicCo2KgPerDay']*scale,
            stackSo2T=cl['stackGas']['so2KgPerDay']*scale,stackHclT=cl['stackGas']['hclKgPerDay']*scale,
            feedEnergyKWh=e['wasteKwhPerDay']*days,netElectricKWh=e['netElectricKwhPerDay']*days,
            usefulHeatKWh=e['usefulHeatKwhPerDay']*days,auxElectricKWh=e['auxElectricKwhPerDay']*days,
            unusedEnergyKWh=e['unrecoveredOrUnusedKwhPerDay']*days,wetLhv=e['wasteLhvMjPerKgAsReceived'])
        for prefix,mass in [('bottom',r['bottomAshT']),('apc',r['apcResidueT'])]:
            r[prefix+'TreatmentT']=mass*s[prefix+'TreatmentFraction'];r[prefix+'DisposalT']=mass*s[prefix+'DisposalFraction'];r[prefix+'UnresolvedT']=mass*(1-s[prefix+'TreatmentFraction']-s[prefix+'DisposalFraction'])
            # Numerical roundoff at exact full allocation is not an unresolved negative flow.
            r[prefix+'UnresolvedT']=max(0,r[prefix+'UnresolvedT'])
            near(mass,fsum(r[prefix+k] for k in ('TreatmentT','DisposalT','UnresolvedT')),'Declared solid fates')
        near(available,processed+r['capacityBypassT']+r['unselectedT'],'Exclusive allocation');near(stored,processed+r['residualOutsideProcessT'],'Exclusive residual')
        near(processed+r['airT']+r['reagentT'],fsum(r[k] for k in ('bottomAshT','apcResidueT','stackGasT','stackDustT')),'WtE total mass',1e-5)
        near(r['feedEnergyKWh'],r['netElectricKWh']+r['auxElectricKWh']+r['usefulHeatKWh']+r['unusedEnergyKWh'],'WtE energy',1e-5)
        rows.append(r)
    need(rows and any(r['processedT']>0 for r in rows),'Selected component has no available feed')
    totals={k:fsum(r[k] for r in rows) for k in rows[0] if k not in ('year','days','wetLhv')}
    record=dict(schema='oe-science-wte/1',source=source(parent,b,q),query=deepcopy(q),result=dict(status='SCREENING',basis='REPRESENTED_DAY_AVERAGE_PRE_DECAY',annual=rows,totals=totals,
        peak={},limitations=LIMITS,scientificAcceptance='NOT_ASSERTED',baselineChanged=False,projectWritten=False))
    record['sha256']=sha(record);need(len(encode(record))<=MAX_PROCESS_RECORD,'Process record size');return record


def restore(raw,parent,b):
    r=parse(raw,MAX_PROCESS_RECORD);fields(r,'schema source query result sha256')
    need(r['schema']=='oe-science-wte/1' and r['sha256']==sha({k:v for k,v in r.items() if k!='sha256'}),'Thermal record checksum mismatch')
    q=validate(r['query']);need(isinstance(r['source'],dict) and r['source'].get('studyBinding')==parent['binding'],'Thermal record belongs to a different study, plan or algorithm')
    need(r['source']==source(parent,b,q),'Thermal record belongs to a different study, plan or algorithm')
    return {**q,'acknowledged':False}
