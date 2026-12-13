#!/usr/bin/env python3
"""Owned direct landfill receiving and bounded WtE screening; independent Python adapters."""
import argparse
import json
from pathlib import Path
import sys
from terminal_intake import preview_intake, owned, digest, read_plan, shared, need
from owned_compost import preview_owned_biological, inputs, source, number, same, report_value
from openenviro.waste_to_energy import calculate_waste_to_energy
from openenviro.landfill import LandfillCapacityYear, calculate_landfill_capacity_schedule

ROOT = Path(__file__).resolve().parents[2]
PATHS = ('packages/core/src/wasteToEnergy.ts', 'packages/core/src/landfillCapacity.ts', 'packages/python/src/openenviro/waste_to_energy.py', 'packages/python/src/openenviro/landfill.py')
DISPOSAL_MODEL_FINGERPRINT = 'sha256:' + digest(''.join(p + ':' + digest((ROOT/p).read_bytes().replace(b'\r\n', b'\n')) + '\n' for p in PATHS).encode())
LIMIT, SCHEMA, SCOPE = 524288, 'openenviro-owned-disposal-plan-v1', 'PROJECT_BOUND_OWNED_DISPOSAL_DESIGN_DAY'
ELEMENTS = 'CHONSP'
WH, WO = 2*1.008/18.016, 16/18.016
ASH_POLICY = 'CHONS_ONLY_P_AND_UNCHARACTERIZED_INERT_NO_CHLORINE_ASSUMED'
OP = ('capacityKgPerHour','scheduledHoursPerDay','availabilityFraction','minimumWasteLhvMjPerKg','excessAirRatio','boilerEfficiency','electricFractionOfRecovered','heatFractionOfRecovered','heatUtilizationFraction','auxElectricKwhPerDay','flyAshFraction','flyAshCaptureFraction','source')


def basis(r):
    return dict(r['basis'], intakePlanSha256=r['intakePlanSha256'], disposalModelFingerprint=DISPOSAL_MODEL_FINGERPRINT)


def select(r, dest, kind):
    d = next((x for x in r['destinations'] if x['id'] == dest and x['kind'] == kind), None)
    need(d is not None, 'Unknown or wrong owned '+kind+' destination')
    return d


def inventory(v):
    return {e:v['elementMasses'][e]+(v['waterMass']*WH if e=='H' else v['waterMass']*WO if e=='O' else 0) for e in ELEMENTS}


def inspect_owned_disposal(a, r, c, i, thermal_id, landfill_id):
    intake = preview_intake(*inputs(a,r,c,i)); b=basis(intake)
    return dict(status='PLAN_REQUIRED', scope=SCOPE, basis=b, thermalDestination=select(intake,thermal_id,'THERMAL'), landfillDestination=select(intake,landfill_id,'LANDFILL'), planTemplate=dict(schema=SCHEMA,basis=b,thermalDestinationId=thermal_id,landfillDestinationId=landfill_id,thermal=dict(ashPolicy=None,heatingValue=None,fossilCarbonFraction=None,source=None,operation=None),landfill=None))


def thermal_screen(d,p):
    shared.exact(p,('ashPolicy','heatingValue','fossilCarbonFraction','source','operation'),'thermal')
    need(p['ashPolicy']==ASH_POLICY,'Explicit inert P and unknown dry inventory screening assumption required')
    source(p['source']);op=shared.exact(p['operation'],OP,'operation');source(op['source'])
    v=d['daily'];wet,dry,water=(number(v[k]) for k in ('wetMass','dryMass','waterMass'));els=v['elementMasses'];inert=els['P']+v['uncharacterizedDryMass']
    need(wet>0 and dry>0 and wet*1000<=1e9,'Positive owned wet and dry thermal feed required')
    same(wet,dry+water,'wet basis');same(dry,sum(els.values())+v['uncharacterizedDryMass'],'dry basis')
    feed=dict(id=d['id'],wetKgPerDay=wet*1000,moistureFraction=water/wet,dry={**{e:els[e]/dry for e in ELEMENTS[:5]},'Cl':0,'ash':inert/dry},fossilCarbonFraction=p['fossilCarbonFraction'],heatingValue=p['heatingValue'],source=p['source'])
    result=calculate_waste_to_energy(dict(feeds=[feed],auxiliaryFuel=None,**op,calciumHydroxideKgPerDay=0,hclCaptureFraction=0,so2CaptureFraction=0))
    need(result['throughput']['unprocessedWetKgPerDay']==0,'Owned thermal throughput below allocated intake; revise allocation')
    same(result['feeds'][0]['dryKgPerDay'],dry*1000,'engine dry');same(result['feeds'][0]['waterKgPerDay'],water*1000,'engine water')
    q=result['cleaning'];g=q['stackGas'];air=result['combustion']['dryAirKgPerDay']/1000;o2=result['combustion']['theoreticalOxygenKgPerDay']*op['excessAirRatio']/1000;n2=air-o2
    ash=(q['bottomAshKgPerDay']+q['dryCleaningResidueKgPerDay']+q['stackDustKgPerDay'])/1000;same(ash,inert,'inert ash')
    ei=inventory(v);ei['O']+=o2;ei['N']+=n2
    eo=dict(C=g['co2KgPerDay']/1000*12.01/44.01,H=g['waterVaporKgPerDay']/1000*WH,O=g['co2KgPerDay']/1000*32/44.01+g['waterVaporKgPerDay']/1000*WO+g['so2KgPerDay']/1000*32/64.06+g['oxygenKgPerDay']/1000,N=g['nitrogenKgPerDay']/1000,S=g['so2KgPerDay']/1000*32.06/64.06,P=els['P'])
    for e in ELEMENTS:same(ei[e],eo[e],'thermal '+e)
    outputs=dict(stackGasTonnesPerDay=q['stackGasKgPerDay']/1000,bottomAshTonnesPerDay=q['bottomAshKgPerDay']/1000,capturedDryAshTonnesPerDay=q['dryCleaningResidueKgPerDay']/1000,stackDustTonnesPerDay=q['stackDustKgPerDay']/1000)
    in_mass,out_mass=wet+air,sum(outputs.values());same(in_mass,out_mass,'thermal mass')
    return dict(destinationId=d['id'],declared=p,feed=feed,result=result,ledger=dict(unit='t/day',externalDryAirTonnesPerDay=air,externalOxygenTonnesPerDay=o2,externalNitrogenTonnesPerDay=n2,inputTonnesPerDay=in_mass,outputs=outputs,outputTonnesPerDay=out_mass,massResidualTonnesPerDay=in_mass-out_mass,elementInputTonnesPerDay=ei,elementOutputTonnesPerDay=eo,inertAshTonnesPerDay=ash,phosphorusInAshTonnesPerDay=els['P']))


def landfill_screen(d,p,b):
    shared.exact(p,('compactedDensity','coverFractionOfWasteVolume','reserveFraction','availableAirspace','source'),'landfill');source(p['source'])
    density=number(p['compactedDensity'],1e-6,100);cover=number(p['coverFractionOfWasteVolume'],0,100);reserve=number(p['reserveFraction'],0,100);available=p['availableAirspace']
    if available is not None:number(available,0,1e15)
    annual=None
    if d['annual'] is not None:
        annual=report_value(calculate_landfill_capacity_schedule([LandfillCapacityYear(annual_landfill=d['annual']['wetMass'],compacted_density=density,cover_fraction_of_waste_volume=cover,year=b['designYear'])],reserve_fraction=reserve,available_airspace=available))
        same(annual['totalLandfillMass'],d['daily']['wetMass']*b['representedDays'],'landfill annual');same(annual['wasteVolume']*density,annual['totalLandfillMass'],'landfill volume');same(annual['occupiedVolume'],annual['wasteVolume']+annual['coverVolume'],'cover volume')
    return dict(destinationId=d['id'],declared=p,directStoredDaily=d['daily'],annualAirspaceStatus='REPEAT_ASSUMPTION_REQUIRED' if annual is None else 'REPRESENTED_DESIGN_YEAR_ONLY',annualAirspace=annual,elementStoredTonnesPerDay=inventory(d['daily']))


def preview_owned_disposal(a,r,c,i,plan,ad=None,compost=None):
    files=inputs(a,r,c,i);raw=owned(plan,LIMIT);need((ad is None)==(compost is None),'Both biological plans required together')
    p=shared.exact(read_plan(raw),('schema','basis','thermalDestinationId','landfillDestinationId','thermal','landfill'),'disposal plan');need(p['schema']==SCHEMA,'Unsupported owned disposal plan')
    intake=preview_intake(*files);b=basis(intake);shared.exact(p['basis'],b.keys(),'basis')
    for k,v in b.items():
        x=p['basis'][k];need((type(x) in (int,float) if type(v) in (int,float) else type(x) is type(v)) and x==v,'Stale owned disposal basis')
    td=select(intake,p['thermalDestinationId'],'THERMAL');ld=select(intake,p['landfillDestinationId'],'LANDFILL')
    thermal=thermal_screen(td,p['thermal']);landfill=landfill_screen(ld,p['landfill'],b);bio=None if ad is None else preview_owned_biological(*files,owned(ad,LIMIT),owned(compost,LIMIT))
    ids=[td['id'],ld['id']]+([] if bio is None else [bio['ad']['destinationId'],bio['compost']['destinationId']]);need(len(set(ids))==len(ids),'Duplicate owned process destination')
    other=[dict(id=x['id'],kind=x['kind'],daily=x['daily']) for x in intake['destinations'] if x['id'] not in ids]
    tl=thermal['ledger'];al=None if bio is None else bio['ad']['ledger'];cl=None if bio is None else bio['compost']['ledger'];water=0 if bio is None else bio['selectedBoundary']['externalWaterTonnesPerDay'];oxygen=0 if bio is None else bio['selectedBoundary']['externalConsumedOxygenTonnesPerDay']
    selected=intake['closure']['selected'];ei=inventory(selected);ei['H']+=water*WH;ei['O']+=water*WO+oxygen+tl['externalOxygenTonnesPerDay'];ei['N']+=tl['externalNitrogenTonnesPerDay']
    eo={e:tl['elementOutputTonnesPerDay'][e]+landfill['elementStoredTonnesPerDay'][e]+(0 if al is None else al['elementOutputKgPerDay'][e]/1000)+(0 if cl is None else cl['elementOutputTonnesPerDay'][e])+sum(inventory(x['daily'])[e] for x in other) for e in ELEMENTS}
    for e in ELEMENTS:same(ei[e],eo[e],'joint '+e)
    outputs=dict(thermalTonnesPerDay=tl['outputTonnesPerDay'],directStoredTonnesPerDay=ld['daily']['wetMass'],adReactorTonnesPerDay=0 if al is None else al['outputKgPerDay']/1000,compostReactionTonnesPerDay=0 if cl is None else cl['outputTonnesPerDay'],pendingTonnesPerDay=sum(x['daily']['wetMass'] for x in other))
    in_mass=selected['wetMass']+water+oxygen+tl['externalDryAirTonnesPerDay'];out_mass=sum(outputs.values());same(in_mass,out_mass,'joint selected mass')
    return dict(schema='openenviro-owned-disposal-report-v1',status='PREVIEW',scope=SCOPE if bio is None else 'PROJECT_BOUND_OWNED_FOUR_PROCESS_DESIGN_DAY',basis=b,disposalPlanSha256=digest(raw),thermal=thermal,landfill=landfill,biological=None if bio is None else dict(ad=bio['ad'],compost=bio['compost']),otherUnprocessed=other,selectedBoundary=dict(unit='t/day',selectedWetTonnesPerDay=selected['wetMass'],outsideSelectionWetTonnesPerDay=intake['closure']['outsideSelectionWetMass'],externalWaterTonnesPerDay=water,externalConsumedOxygenTonnesPerDay=oxygen,externalDryAirTonnesPerDay=tl['externalDryAirTonnesPerDay'],inputTonnesPerDay=in_mass,outputs=outputs,outputTonnesPerDay=out_mass,massResidualTonnesPerDay=in_mass-out_mass,elementInputTonnesPerDay=ei,elementOutputTonnesPerDay=eo),annualProcess=None,application='NOT_APPLIED',authenticity='NOT_ESTABLISHED',limitations=['CONCEPTUAL_WTE_COMPLETE_OXIDATION','INERT_P_AND_UNKNOWN_DRY_NO_CHLORINE_ASSUMED','NO_AUXILIARY_FUEL_OR_CHEMICAL_SCRUBBING','ASH_AND_BIOLOGICAL_OUTPUTS_NOT_ROUTED','DIRECT_LANDFILL_STORAGE_NOT_GAS_OR_LEACHATE_MODEL','COVER_AND_RESERVE_VOLUME_ONLY','NO_ANNUAL_PROCESS_ESTIMATE','NO_SITE_OR_EMISSION_COMPLIANCE'])


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('command',choices=('inspect','preview','joint'))
    for field in ('archive','routing','connected','intake'):parser.add_argument(field,type=Path)
    parser.add_argument('target');parser.add_argument('extra',nargs='*');parser.add_argument('--out',type=Path);args=parser.parse_args()
    try:
        need(len(args.extra)=={'inspect':1,'preview':0,'joint':2}[args.command],'Invalid arguments')
        files=[shared.bounded_file(args.archive,1048576),*(shared.bounded_file(getattr(args,k),LIMIT) for k in ('routing','connected','intake'))]
        report=inspect_owned_disposal(*files,args.target,args.extra[0]) if args.command=='inspect' else preview_owned_disposal(*files,shared.bounded_file(Path(args.target),LIMIT),*(shared.bounded_file(Path(x),LIMIT) for x in args.extra))
        data=(json.dumps(report,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n').encode('utf-8');need(len(data)<=4*1024*1024,'Report size limit')
        if args.out is None:sys.stdout.buffer.write(data)
        else:
            with args.out.open('xb') as f:f.write(data)
    except (ValueError,OSError,OverflowError,TypeError,KeyError) as error:
        print('OWNED DISPOSAL STOP:',error,file=sys.stderr);return 1
    return 0


if __name__=='__main__':raise SystemExit(main())
