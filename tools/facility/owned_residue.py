#!/usr/bin/env python3
"""Independent project-bound secondary-storage screening. No site or material acceptance."""
import argparse
import json
import math
from pathlib import Path
import sys
from terminal_intake import owned, digest, read_plan, shared, need, declaration, integer
from owned_disposal import preview_owned_disposal, inventory

SCHEMA = 'openenviro-owned-residue-plan-v1'
IDS = ('digestate', 'compost-reaction-remainder', 'bottom-ash', 'captured-ash')
POLICY = 'UNIFORM_INERT_ASH_P_SPLIT_SCREENING_ONLY'
ELEMENTS = 'CHONSP'
LIMIT = 524288
HERE = Path(__file__).resolve().parent
FILES = ('residue_ledger.mjs', 'owned_residue.py', 'owned_residue.mjs')
FINGERPRINT = 'sha256:' + digest(''.join(p + ':' + digest((HERE / p).read_bytes().replace(b'\r\n', b'\n')) + '\n' for p in FILES).encode())


def quantity(x, upper=1e15):
    need(type(x) in (int, float) and math.isfinite(x) and 0 <= x <= upper, 'Invalid residue quantity')
    return x if x else 0


def close(a, b, label):
    need(math.isfinite(a) and math.isfinite(b) and abs(a-b) <= 1e-9 + 1e-10*max(abs(a),abs(b)), 'Residue balance: '+label)


def subtract(a,b):
    if a<b:close(a,b,'negative residue inventory')
    return quantity(max(0,a-b))


def scale(a, f):
    n = quantity(a*f)
    need(not a or not f or n>0, 'Positive residue inventory underflow')
    return n


def parcel(name, mass, elements):
    quantity(mass)
    for e in ELEMENTS:quantity(elements[e])
    return dict(id=name,wetTonnesPerDay=mass,elementsTonnesPerDay=elements,uncharacterizedTonnesPerDay=subtract(mass,sum(elements.values())))


def aggregate(name, parcels):
    return parcel(name,sum(x['wetTonnesPerDay'] for x in parcels),{e:sum(x['elementsTonnesPerDay'][e] for x in parcels) for e in ELEMENTS})


def checked_total(rows, mass, elements):
    p=aggregate('boundary',rows)
    close(p['wetTonnesPerDay'],mass,'total mass')
    for e in ELEMENTS:close(p['elementsTonnesPerDay'][e],elements[e],'total '+e)
    return p


def molecule(name, mass, weights):
    mw=sum(weights.values())
    return parcel(name,mass,{e:mass*weights.get(e,0)/mw for e in ELEMENTS})


def remainder(name,mass,initial,removed):
    return parcel(name,mass,{e:subtract(initial[e],removed['elementsTonnesPerDay'][e]) for e in ELEMENTS})


def context_from_report(r,intake):
    need(r['scope']=='PROJECT_BOUND_OWNED_FOUR_PROCESS_DESIGN_DAY' and r['status']=='PREVIEW' and r['application']=='NOT_APPLIED','Full four-process preview required')
    ad,co=r['biological']['ad'],r['biological']['compost'];al,cl,tl=r['biological']['ad']['ledger'],co['ledger'],r['thermal']['ledger'];l=r['landfill'];s=r['selectedBoundary']
    co2={'C':12.01,'O':32};ammonia={'N':14.01,'H':3*1.008}
    aout=al['outputs'];aelems={e:al['elementOutputKgPerDay'][e]/1000 for e in ELEMENTS}
    ag=aggregate('ad-gas',[molecule('methane',aout['methaneKgPerDay']/1000,{'C':12.01,'H':4*1.008}),molecule('carbon-dioxide',aout['carbonDioxideKgPerDay']/1000,co2),molecule('separate-ammonia',aout['separateAmmoniaEquivalentKgPerDay']/1000,ammonia),molecule('separate-sulfide',aout['separateSulfideEquivalentKgPerDay']/1000,{'S':32.06,'H':2*1.008})])
    dg=remainder(IDS[0],aout['digestateKgPerDay']/1000,aelems,ag)
    checked_total([dg,ag],al['outputKgPerDay']/1000,aelems)
    cout=cl['outputs'];celems=cl['elementOutputTonnesPerDay'];cg=aggregate('compost-gas',[molecule('carbon-dioxide',cout['carbonDioxideTonnesPerDay'],co2),molecule('ammonia',cout['ammoniaEquivalentTonnesPerDay'],ammonia)])
    cr=remainder(IDS[1],cout['remainingDryTonnesPerDay']+cout['freeWaterTonnesPerDay'],celems,cg)
    checked_total([cr,cg],cl['outputTonnesPerDay'],celems)
    ash,ph=tl['inertAshTonnesPerDay'],tl['phosphorusInAshTonnesPerDay'];touts=tl['outputs']
    ash_rows=[]
    for name,key in ((IDS[2],'bottomAshTonnesPerDay'),(IDS[3],'capturedDryAshTonnesPerDay'),('stack-dust','stackDustTonnesPerDay')):
        mass=touts[key];ash_rows.append(parcel(name,mass,{e:scale(ph,mass/ash) if e=='P' and ash>0 else 0 for e in ELEMENTS}))
    bottom,captured,dust=ash_rows;allash=aggregate('ash',ash_rows);close(allash['wetTonnesPerDay'],ash,'ash mass');close(allash['elementsTonnesPerDay']['P'],ph,'ash P')
    tg=remainder('stack-gas',touts['stackGasTonnesPerDay'],tl['elementOutputTonnesPerDay'],allash)
    checked_total([*ash_rows,tg],tl['outputTonnesPerDay'],tl['elementOutputTonnesPerDay'])
    direct=parcel('direct-landfill',l['directStoredDaily']['wetMass'],l['elementStoredTonnesPerDay'])
    pending=[dict(parcel('pending:'+x['id'],x['daily']['wetMass'],inventory(x['daily'])),kind=x['kind']) for x in r['otherUnprocessed']]
    transferable=[dg,cr,bottom,captured];other=[ag,cg,tg,dust,*pending];boundary=checked_total([direct,*transferable,*other],s['inputTonnesPerDay'],s['elementInputTonnesPerDay'])
    dest=next((x for x in intake['destinations'] if x['id']==l['destinationId'] and x['kind']=='LANDFILL'),None);need(dest is not None,'Missing receiving destination')
    b=dict(r['basis'],disposalPlanSha256=r['disposalPlanSha256'],adPlanSha256=ad['planSha256'],compostPlanSha256=co['planSha256'],residueModelFingerprint=FINGERPRINT)
    landfill=dict(destinationId=l['destinationId'],capacityWetTonnesPerDay=dest['capacityWetTonnesPerDay'],**l['declared'],directAnnualAirspace=l['annualAirspace'],repeatDays=None if l['annualAirspace'] is None else r['basis']['representedDays'])
    summary={k:s[k] for k in ('selectedWetTonnesPerDay','outsideSelectionWetTonnesPerDay','externalWaterTonnesPerDay','externalConsumedOxygenTonnesPerDay','externalDryAirTonnesPerDay')}
    summary.update(methaneNm3PerDay=ad['methaneNm3PerDay'],compostMoistureFraction=co['initialMoistureFraction'],compostCarbonNitrogenRatio=co['initialCarbonNitrogenRatio'],netElectricKwhPerDay=r['thermal']['result']['energy']['netElectricKwhPerDay'])
    return dict(basis=b,transferable=transferable,other=other,direct=direct,boundary=boundary,landfill=landfill,summary=summary)


def template(context):
    return dict(schema=SCHEMA,basis=context['basis'].copy(),ashPolicy=POLICY,receivingDestinationId=context['landfill']['destinationId'],source='',repeatAssumption=None,allocations=[dict(id=x,storagePartsPerMillion=0,compactedDensity=None) for x in IDS])


def inspect_owned_residue(*sources):
    need(len(sources)==7,'Seven upstream files required')
    f=[owned(x,1048576 if j==0 else LIMIT) for j,x in enumerate(sources)]
    c=context_from_report(preview_owned_disposal(*f),read_plan(f[3]));return dict(context=c,planTemplate=template(c))


def evaluate(context,p):
    shared.exact(p,('schema','basis','ashPolicy','receivingDestinationId','source','repeatAssumption','allocations'),'residue plan')
    need(p['schema']==SCHEMA and p['ashPolicy']==POLICY,'Explicit ash partition assumption required')
    shared.exact(p['basis'],context['basis'].keys(),'basis')
    for k,v in context['basis'].items():
        x=p['basis'][k];need((type(x) in (int,float) if type(v) in (int,float) else type(x) is type(v)) and x==v,'Stale residue basis')
    need(p['receivingDestinationId']==context['landfill']['destinationId'],'Wrong receiving destination');declaration(p['source'])
    land=context['landfill'];days=land['repeatDays'];repeat=p['repeatAssumption'] is not None
    if repeat:declaration(p['repeatAssumption']);need(integer(days) and 0<days<=366,'Upstream represented-year repeat required')
    need(type(p['allocations']) is list and len(p['allocations'])==len(IDS),'Four ordered residue allocations required')
    rows=[]
    for j,(x,a) in enumerate(zip(context['transferable'],p['allocations'])):
        shared.exact(a,('id','storagePartsPerMillion','compactedDensity'),'allocation');need(a['id']==x['id']==IDS[j],'Wrong or duplicate residue allocation')
        n=a['storagePartsPerMillion'];density=a['compactedDensity'];need(integer(n) and 0<=n<=1000000,'Invalid integer ppm allocation')
        if density is not None:need(quantity(density,100)>=1e-6,'Positive declared density required')
        if repeat and n>0 and x['wetTonnesPerDay']>0:need(density is not None,'Density required for stored residue')
        f=n/1000000
        def part(k):return parcel(x['id'],scale(x['wetTonnesPerDay'],k),{e:scale(x['elementsTonnesPerDay'][e],k) for e in ELEMENTS})
        stored,remain=part(f),part(1-f);checked_total([stored,remain],x['wetTonnesPerDay'],x['elementsTonnesPerDay'])
        rows.append(dict(id=x['id'],available=x,stored=stored,remaining=remain,compactedDensity=density,storagePartsPerMillion=n))
    landfill=aggregate('combined-landfill',[context['direct'],*(x['stored'] for x in rows)]);remaining=aggregate('unallocated-residues',[x['remaining'] for x in rows]);other=aggregate('other-boundary',context['other']);boundary=context['boundary'];output=checked_total([landfill,remaining,other],boundary['wetTonnesPerDay'],boundary['elementsTonnesPerDay'])
    cap=land['capacityWetTonnesPerDay'];margin=None if cap is None else cap-landfill['wetTonnesPerDay'];intake_status='UNKNOWN' if margin is None else 'WITHIN_DECLARED_LIMIT' if margin>=0 else 'EXCEEDS_DECLARED_LIMIT'
    annual=None
    if repeat:
        dv=scale(context['direct']['wetTonnesPerDay'],days)/land['compactedDensity'];volumes=[dict(id=x['id'],wasteVolume=0 if x['stored']['wetTonnesPerDay']==0 else scale(x['stored']['wetTonnesPerDay'],days)/x['compactedDensity']) for x in rows];wv=quantity(dv+sum(x['wasteVolume'] for x in volumes));cv=scale(wv,land['coverFractionOfWasteVolume']);occ=quantity(wv+cv);rv=scale(occ,land['reserveFraction']);target=quantity(occ+rv);available=land['availableAirspace']
        annual=dict(representedDays=days,designYear=context['basis']['designYear'],annualStoredTonnes=scale(landfill['wetTonnesPerDay'],days),directWasteVolume=dv,residueVolumes=volumes,wasteVolume=wv,coverVolume=cv,occupiedVolume=occ,reserveVolume=rv,targetAirspace=target,availableAirspace=available,occupiedMargin=None if available is None else available-occ,targetMargin=None if available is None else available-target)
    return dict(schema='openenviro-owned-residue-report-v1',scope='PROJECT_BOUND_SECONDARY_STORAGE_SCREENING',status='PREVIEW',application='NOT_APPLIED',authenticity='NOT_ESTABLISHED',basis=context['basis'].copy(),plan=p,summary=context['summary'],rows=rows,other=context['other'],direct=context['direct'],landfill=landfill,remaining=remaining,boundary=dict(input=boundary,output=output,massResidualTonnesPerDay=boundary['wetTonnesPerDay']-output['wetTonnesPerDay']),receiving=dict(capacityWetTonnesPerDay=cap,marginTonnesPerDay=margin,intakeStatus=intake_status,directAnnualAirspace=land['directAnnualAirspace']),annual=annual,annualProcess=None,limitations=['SECONDARY_STORAGE_SCENARIO_ONLY','NO_RESIDUE_CLASSIFICATION_OR_SITE_ACCEPTANCE','ASH_P_UNIFORM_INERT_SPLIT_ASSUMPTION','NO_MATURE_COMPOST_YIELD','NO_GAS_OR_STACK_DUST_TRANSFER','NO_ANNUAL_PROCESS_ENERGY_OR_GAS_ESTIMATE','OUTSIDE_SELECTION_NOT_ALLOCATED','NOT_APPLIED'])


def preview_owned_residue(*sources):
    need(len(sources)==8,'Seven upstream files and residue plan required');raw=owned(sources[-1],LIMIT);c=inspect_owned_residue(*sources[:-1])['context'];return dict(evaluate(c,read_plan(raw)),residuePlanSha256=digest(raw))


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('command',choices=('inspect','preview'));parser.add_argument('files',nargs='+',type=Path);parser.add_argument('--out',type=Path);args=parser.parse_args()
    try:
        need(len(args.files)==(7 if args.command=='inspect' else 8),'Wrong file count');f=[shared.bounded_file(x,1048576 if j==0 else LIMIT) for j,x in enumerate(args.files)];r=inspect_owned_residue(*f) if args.command=='inspect' else preview_owned_residue(*f);data=(json.dumps(r,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n').encode('utf-8');need(len(data)<=4*1024*1024,'Report size limit')
        if args.out is None:sys.stdout.buffer.write(data)
        else:
            with args.out.open('xb') as out:out.write(data)
    except (ValueError,OSError,OverflowError,TypeError,KeyError) as error:print('OWNED RESIDUE STOP:',error,file=sys.stderr);return 1
    return 0


if __name__=='__main__':raise SystemExit(main())
