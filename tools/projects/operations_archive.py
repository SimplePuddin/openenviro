#!/usr/bin/env python3
"""Offline connected operations archives, with explicit planning flow boundaries.

Reuses existing Python scientific solvers. Network aggregation, economics and
recipe orchestration mirror the unchanged TypeScript contracts in this tool.
No archive extraction, network access, publication or workspace mutation.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import math
import re
import sys
from dataclasses import asdict, is_dataclass
from pathlib import Path
import engineering_archive as engine
import project_archive as shared
from openenviro.fleet import HCSInput, SCSInput, TransferInput, calculate_hcs, calculate_scs, calculate_transfer
from openenviro.compost import (AerobicMaterial, CompostAmendment, AerationSettings,
    calculate_compost_mix, solve_moisture_target, solve_cn_target, solve_joint_targets, calculate_compost_aeration)
from openenviro.compost_facility import (WindrowGeometryInput, WindrowCapacityInput,
    CompostFacilityInput, calculate_windrow_geometry, calculate_windrow_capacity, calculate_compost_facility)

CONTRACT = shared.read_json(Path(__file__).with_name('operations_contract.json').read_bytes())
MODEL = CONTRACT['model']
FLEET_BASES = CONTRACT['fleetBases']
SCOPE = 'connected-city-operations-v1'
MATERIAL = ('moistureFraction','carbonFraction','nitrogenFraction','hydrogenFraction','oxygenFraction','oxidationFraction')
AIR = ('oxygenMassFraction','airDensity','airFactor','deliveryHours')
GEOMETRY = ('baseWidth','topWidth','height','length','aisleWidth','endClearance')
PROCESS = ('bulkDensity','activeDays','curingDays','volumeReductionFraction','supportAreaFraction','drySolidsLossFraction','productMoistureFraction')
VEHICLE = ('fuelLitresPer100Km','extraFuelLitresPerTrip','crewCostPerVehicleDay','maintenanceCostPerKm','purchaseCostPerVehicle','usefulLifeYears')
SIDES = ('hcs','scs','transfer')
VARIABLE = {'hcs':{'shiftHours','offRouteFraction','nominalPayload'},
            'scs':{'shiftHours','offRouteFraction','vehicleVolume','maxPayload'},
            'transfer':{'shiftHours','offRouteFraction','nominalPayload'}}

def name(value):
    value=shared.text(value,'Operations name',160,False)
    shared.require('\u0085' not in value,'NEL is unsupported in portable names')
    return value

def material(value):
    shared.exact(value,('name',*MATERIAL),'material properties')
    return {'name':name(value['name']),**engine.picked(value,MATERIAL)}

def parse_document(value):
    shared.exact(value,('kind','schemaVersion','model','engineering','fleet','economics','compost','provenance'),'operations project')
    shared.require(value['kind']=='openenviro-operations-project' and type(value['schemaVersion']) in (int,float) and value['schemaVersion']==1,'Unsupported operations version')
    shared.exact(value['model'],('id','fingerprint'),'model')
    shared.require(value['model']==MODEL,'Unsupported operations model identity')
    f=shared.exact(value['fleet'],('basis','zones','assumptions'),'fleet')
    shared.require(type(f['basis']) is str and f['basis'] in FLEET_BASES,'Unsupported fleet coefficient basis')
    shared.require(type(f['zones']) is list and 1<=len(f['zones'])<=30,'Provide one to thirty service zones')
    zones=[]
    for z in f['zones']:
        shared.exact(z,('name','share','collectionKm','transferKm'),'zone')
        zones.append({'name':name(z['name']),**engine.picked(z,('share','collectionKm')),
                      'transferKm':None if z['transferKm'] is None else engine.finite(z['transferKm'])})
    shared.exact(f['assumptions'],SIDES,'fleet assumptions')
    basis=FLEET_BASES[f['basis']]
    assumptions={side:engine.numbers(f['assumptions'][side],tuple(basis[side])) for side in SIDES}
    for side in SIDES:
        for key,v in assumptions[side].items():
            shared.require(key in VARIABLE[side] or v==basis[side][key],'Noneditable fleet coefficient differs from its declared basis')
    for key in ('shiftHours','offRouteFraction'):
        shared.require(assumptions['hcs'][key]==assumptions['scs'][key]==assumptions['transfer'][key],'One shared fleet operating control is required')
    e=shared.exact(value['economics'],('operatingDays','fuelPricePerLitre','co2KgPerLitre',*SIDES),'economics')
    economics={**engine.picked(e,('operatingDays','fuelPricePerLitre','co2KgPerLitre')),
               **{side:engine.numbers(e[side],VEHICLE) for side in SIDES}}
    c=shared.exact(value['compost'],('feed','amendment','recipe','air','geometry','process'),'compost')
    shared.require(type(c['feed']) is list and 1<=len(c['feed'])<=12,'Provide one to twelve compost materials')
    feed=[]
    for row in c['feed']:
        shared.exact(row,('share','material'),'feed row')
        feed.append({'share':engine.finite(row['share']),'material':material(row['material'])})
    recipe=c['recipe'];shared.require(type(recipe) is dict and 'mode' in recipe,'Missing recipe mode')
    recipe_fields={'manual':('amendmentMass','waterMass'),'moisture':('targetMoisture',),'cn':('targetCN',),'joint':('targetMoisture','targetCN')}
    shared.require(type(recipe['mode']) is str and recipe['mode'] in recipe_fields,'Unsupported recipe mode')
    fields=recipe_fields[recipe['mode']];shared.exact(recipe,('mode',*fields),'recipe')
    compost={'feed':feed,'amendment':material(c['amendment']),'recipe':{'mode':recipe['mode'],**engine.picked(recipe,fields)},
             'air':engine.numbers(c['air'],AIR),'geometry':engine.numbers(c['geometry'],GEOMETRY),'process':engine.numbers(c['process'],PROCESS)}
    provenance=shared.exact(value['provenance'],('fleet','economics','compost'),'provenance')
    return {'kind':'openenviro-operations-project','schemaVersion':1,'model':dict(MODEL),
            'engineering':engine.parse_document(value['engineering']),'fleet':{'basis':f['basis'],'zones':zones,'assumptions':assumptions},
            'economics':economics,'compost':compost,'provenance':{k:engine.provenance(provenance[k]) for k in ('fleet','economics','compost')}}

def native(value):
    if is_dataclass(value):return native(asdict(value))
    if type(value) in (list,tuple):return [native(v) for v in value]
    if type(value) is dict:return {engine.camel(k).replace('Chon','CHON'):native(v) for k,v in value.items()}
    return value

def fleet_run(settings,mass):
    shared.require(math.isfinite(mass) and mass>=0,'Invalid fleet service load')
    zones=settings['zones'];keys=[shared.js_trim(z['name']).lower() for z in zones]
    shared.require(all(keys) and len(set(keys))==len(keys),'Duplicate service-zone names')
    for z in zones:
        shared.require(0<=z['share']<=1 and z['collectionKm']>=0 and (z['transferKm'] is None or z['transferKm']>=0),'Invalid service-zone share or distance')
    total=sum(z['share'] for z in zones)
    shared.require(abs(total-1)<=1e-9,'Service shares must total one')
    rows=[]
    for z in zones:
        load=mass*(z['share']/total)
        args=lambda side,distance:{**engine.kwargs(settings['assumptions'][side]),'daily_waste':load,'haul_one_way_km':distance}
        rows.append({**z,'dailyWaste':load,
                     'hcs':native(calculate_hcs(HCSInput(**args('hcs',z['collectionKm'])))),
                     'scs':native(calculate_scs(SCSInput(**args('scs',z['collectionKm'])))),
                     'transfer':None if z['transferKm'] is None else native(calculate_transfer(TransferInput(**args('transfer',z['transferKm']))))})
    def leg(r,scs=False):
        return {'feasible':r['feasible'],'vehicles':r['requiredVehicles'],'trips':r['requiredTrips'],
                'routeKm':r['dailyRouteKm'] if scs else r['requiredRouteKmPerDay']}
    def aggregate(legs):
        result={}
        for key in ('vehicles','trips','routeKm'):
            values=[r[key] if r['feasible'] else None for r in legs]
            if None in values:result[key]=None;continue
            value=sum(values)
            shared.require(math.isfinite(value) and (key=='routeKm' or value==int(value) and abs(value)<=2**53-1),'Fleet total exceeds model limits')
            result[key]=value
        return result
    transfers=[leg(r['transfer']) for r in rows if r['transfer'] is not None]
    def system(side):
        collection=[leg(r[side],side=='scs') for r in rows]
        return {'feasible':all(r['feasible'] for r in collection+transfers),
                'collection':aggregate(collection),'transfer':aggregate(transfers),'total':aggregate(collection+transfers)}
    transferred=sum(r['dailyWaste'] for r in rows if r['transfer'] is not None)
    direct=sum(r['dailyWaste'] for r in rows if r['transfer'] is None)
    error=mass-(transferred+direct)
    shared.require(all(math.isfinite(v) for v in (transferred,direct,error)),'Network mass exceeds limits')
    return {'dailyWaste':mass,'rows':rows,'hcs':system('hcs'),'scs':system('scs'),
            'transferredWaste':transferred,'directWaste':direct,'massBalanceError':error}

def economics_run(network,settings):
    days=settings['operatingDays']
    shared.number(days,1,366,True)
    shared.require(settings['fuelPricePerLitre']>=0 and settings['co2KgPerLitre']>=0,'Invalid economic factors')
    for side in SIDES:
        shared.require(all(v>=0 for v in settings[side].values()) and settings[side]['usefulLifeYears']>0,'Invalid vehicle economics')
    annual=network['dailyWaste']*days
    shared.require(math.isfinite(annual),'Annual service mass exceeds limits')
    def leg(r,v):
        shared.require(all(r[k] is not None and r[k]>=0 for k in ('vehicles','routeKm','trips')),'Missing feasible fleet')
        fuel=r['routeKm']*(v['fuelLitresPer100Km']/100)+r['trips']*v['extraFuelLitresPerTrip']
        annual_fuel=fuel*days;investment=r['vehicles']*v['purchaseCostPerVehicle']
        return {'dailyFuel':fuel,'annualFuel':annual_fuel,'annualCO2Kg':annual_fuel*settings['co2KgPerLitre'],
                'annualFuelCost':annual_fuel*settings['fuelPricePerLitre'],
                'annualCrewCost':r['vehicles']*v['crewCostPerVehicleDay']*days,
                'annualMaintenanceCost':r['routeKm']*v['maintenanceCostPerKm']*days,
                'investmentCost':investment,'annualCapitalCost':investment/v['usefulLifeYears']}
    def system(side):
        if not network[side]['feasible']:return None
        collection=leg(network[side]['collection'],settings[side])
        transfer=leg(network[side]['transfer'],settings['transfer'])
        total={key:collection[key]+transfer[key] for key in collection}
        operating=total['annualFuelCost']+total['annualCrewCost']+total['annualMaintenanceCost']
        cost=operating+total['annualCapitalCost']
        result={'collection':collection,'transfer':transfer,**total,'annualOperatingCost':operating,'annualCost':cost,
                'dailyCO2Kg':total['annualCO2Kg']/days,'dailyCost':cost/days,
                'costPerTonne':cost/annual if annual>0 else None,'fuelPerTonne':total['annualFuel']/annual if annual>0 else None,
                'co2KgPerTonne':total['annualCO2Kg']/annual if annual>0 else None}
        shared.require(all(math.isfinite(v) for v in [*collection.values(),*transfer.values(),*[v for v in result.values() if v is not None and type(v) is not dict]]),'Economics exceeds limits')
        return result
    hcs=system('hcs');scs=system('scs')
    return {'annualWaste':annual,'hcs':hcs,'scs':scs,
            'annualCostDifference':scs['annualCost']-hcs['annualCost'] if hcs is not None and scs is not None else None,
            'annualCO2DifferenceKg':scs['annualCO2Kg']-hcs['annualCO2Kg'] if hcs is not None and scs is not None else None}

def sdk_materials(rows):
    return [AerobicMaterial(**engine.kwargs({**r,'name':shared.js_trim(r['name'])})) for r in rows]

def compost_run(settings,mass):
    shared.require(math.isfinite(mass) and mass>=0,'Invalid compost incoming mass')
    shares=[r['share'] for r in settings['feed']];total=sum(shares)
    shared.require(all(0<=v<=1 for v in shares) and abs(total-1)<=1e-8,'Wet-basis feed shares must total one')
    for p in [r['material'] for r in settings['feed']]+[settings['amendment']]:
        shared.require(all(0<=p[k]<=1 for k in MATERIAL),'Invalid material fractions')
    feed=[{**r['material'],'wetMass':mass*(r['share']/total)} for r in settings['feed']]
    initial=calculate_compost_mix(sdk_materials(feed))
    amendment=settings['amendment'];choice=settings['recipe']
    calculate_compost_mix(sdk_materials([*feed,{**amendment,'wetMass':0}]))
    amendment_mass=0;water_mass=0;feasible=True
    if choice['mode']=='manual':
        amendment_mass=choice['amendmentMass'];water_mass=choice['waterMass']
    elif initial.total_wet_mass>0:
        a=CompostAmendment(shared.js_trim(amendment['name']),amendment['moistureFraction'],amendment['carbonFraction'],amendment['nitrogenFraction'])
        incoming=sdk_materials(feed)
        if choice['mode']=='moisture':solved=solve_moisture_target(incoming,a,choice['targetMoisture'])
        elif choice['mode']=='cn':solved=solve_cn_target(incoming,a,choice['targetCN'])
        else:solved=solve_joint_targets(incoming,a,choice['targetMoisture'],choice['targetCN'])
        feasible=solved.feasible
        if feasible:amendment_mass=solved.amendment_mass;water_mass=solved.water_mass
    else:
        if choice['mode']!='cn':shared.require(0<=choice['targetMoisture']<=1,'Invalid target moisture')
        if choice['mode']!='moisture':shared.require(choice['targetCN']>=0,'Invalid target C/N')
    if feasible:
        shared.require(all(math.isfinite(v) and v>=0 for v in (amendment_mass,water_mass)),'Invalid addition masses')
        materials=[*feed,{**amendment,'wetMass':amendment_mass}]
        if water_mass>0:
            names={shared.js_trim(r['name']).lower() for r in materials};water_name='Added water';i=2
            while water_name.lower() in names:water_name='Added water '+str(i);i+=1
            materials.append({'name':water_name,'wetMass':water_mass,'moistureFraction':1,
                              'carbonFraction':0,'nitrogenFraction':0,'hydrogenFraction':0,'oxygenFraction':0,'oxidationFraction':0})
        mix=calculate_compost_mix(sdk_materials(materials))
        recipe={'feasible':True,'amendmentMass':amendment_mass,'waterMass':water_mass,
                'noIncomingFeed':initial.total_wet_mass==0,'materials':materials,'mix':native(mix)}
    else:recipe={'feasible':False,'reason':'NO_FEASIBLE_RECIPE'}
    geometry=WindrowGeometryInput(**engine.kwargs(settings['geometry']))
    geo=calculate_windrow_geometry(geometry)
    capacity=calculate_windrow_capacity(WindrowCapacityInput(geometry,settings['process']['bulkDensity'],0))
    aeration=facility=None
    if feasible:
        aeration=calculate_compost_aeration(sdk_materials(materials),AerationSettings(**engine.kwargs(settings['air'])))
        facility=calculate_compost_facility(CompostFacilityInput(conditioned_wet_mass=mix.total_wet_mass,
            initial_moisture_fraction=mix.moisture_fraction or 0,geometry=geometry,**engine.kwargs(settings['process'])))
    return {'feed':feed,'initial':native(initial),'recipe':recipe,'aeration':native(aeration),
            'geometry':native(geo),'capacity':native(capacity),'facility':native(facility)}

def replay_document(value):
    document=parse_document(value);base=engine.replay_document(document['engineering'])
    if base['status']!='READY':return {'status':base['status'],'issues':[dict(v) for v in base['issues']],'result':None}
    project=document['engineering']['project'];city=shared.replay_document(project)
    year=project['parameters']['designYear']['value'];row=city['annual'][int(year-city['scenario']['projection']['startYear'])]
    blocked=lambda section:{'status':'INVALID','issues':[{'section':section,'code':'CALCULATION'}],'result':None}
    try:
        fleet=fleet_run(document['fleet'],row['dailyGenerated']);shared.json_bytes(fleet)
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('fleet')
    try:
        economics=economics_run(fleet,document['economics']);shared.json_bytes(economics)
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('economics')
    try:
        compost=compost_run(document['compost'],row['dailyCompostFeed']);shared.json_bytes(compost)
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('compost')
    recipe=compost['recipe'];product=None if compost['facility'] is None else compost['facility']['product']
    flows={'representedDays':row['daysInYear'],'generated':row['dailyGenerated'],'recycled':row['dailyRecycled'],
           'residual':row['dailyResidual'],'compostAllocated':row['dailyCompostFeed'],'compostReject':row['dailyCompostReject'],
           'compostRetained':row['dailyCompostRetained'],'directLandfill':row['dailyDirectLandfill'],'landfill':row['dailyLandfill'],
           'fleetServiceLoad':fleet['dailyWaste'],'fleetDirectDelivery':fleet['directWaste'],'fleetTransferLoad':fleet['transferredWaste'],
           'municipalMassBalanceError':(row['dailyGenerated']-row['dailyRecycled'])-row['dailyCompostRetained']-row['dailyLandfill'],
           'fleetMassBalanceError':fleet['massBalanceError'],
           'externalAmendment':recipe['amendmentMass'] if recipe['feasible'] else None,
           'conditioningWater':recipe['waterMass'] if recipe['feasible'] else None,
           'conditionedFeed':recipe['mix']['totalWetMass'] if recipe['feasible'] else None,
           'processWaterAddition':None if product is None else product['netWaterAddition'],
           'grossCompostProduct':None if product is None else product['grossWetProduct'],
           'apparentDrySolidsLoss':None if product is None else product['apparentDrySolidsLoss'],
           'apparentWaterRemoval':None if product is None else product['apparentWaterRemoval'],
           'processMassBalanceError':None if product is None else product['massBalanceError']}
    warnings=[*base['result']['warnings'],'REPRESENTATIVE_COMPOST_CHEMISTRY','FLEET_CO2_IS_DIRECT_COMBUSTION']
    if row['dailyCompostReject']>0:warnings.append('COMPOST_REJECTS_NOT_PROCESS_SCREENING')
    if document['economics']['operatingDays']!=row['daysInYear']:warnings.append('FLEET_OPERATING_DAYS_DIFFER')
    if not fleet['hcs']['feasible']:warnings.append('FLEET_HCS_INFEASIBLE')
    if not fleet['scs']['feasible']:warnings.append('FLEET_SCS_INFEASIBLE')
    if not recipe['feasible']:warnings.append('COMPOST_RECIPE_INFEASIBLE')
    if row['dailyCompostFeed']==0:warnings.append('NO_INCOMING_COMPOST_FEED')
    if recipe['feasible'] and row['dailyCompostFeed']==0 and (recipe['amendmentMass']>0 or recipe['waterMass']>0):warnings.append('MANUAL_ADDITIONS_WITHOUT_FEED')
    if product is not None and product['netWaterAddition']>0:warnings.append('COMPOST_PROCESS_WATER_ADDITION')
    result={'engineering':base['result'],'designYear':year,'flowBasis':dict(CONTRACT['flowBasis']),
            'flows':flows,'fleet':fleet,'economics':economics,'compost':compost,'warnings':warnings}
    try:shared.json_bytes(result)
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('compost')
    return {'status':'READY','issues':[],'result':result}

def pack_project(value):
    document=parse_document(value);project=shared.json_bytes(document);results=shared.json_bytes(replay_document(document))
    manifest={'format':'openenviro-project-archive','version':3,'scope':SCOPE,'encoding':'UTF-8','compression':'STORE',
              'resultPolicy':{'absoluteTolerance':1e-7,'relativeTolerance':1e-10},
              'entries':[{'name':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()} for name,data in (('project.json',project),('results.json',results))]}
    return shared.encode_zip({'manifest.json':shared.json_bytes(manifest),'project.json':project,'results.json':results})

def inspect_archive(data):
    parts=shared.decode_zip(data);manifest=shared.read_json(parts['manifest.json'])
    shared.exact(manifest,('format','version','scope','encoding','compression','resultPolicy','entries'),'manifest')
    shared.require(manifest['format']=='openenviro-project-archive' and type(manifest['version']) in (int,float) and manifest['version']==3 and manifest['scope']==SCOPE and manifest['encoding']=='UTF-8' and manifest['compression']=='STORE','Unsupported operations archive format')
    shared.exact(manifest['resultPolicy'],('absoluteTolerance','relativeTolerance'),'tolerance')
    shared.require(manifest['resultPolicy']=={'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'Unsupported operations replay tolerance')
    shared.require(type(manifest['entries']) is list and len(manifest['entries'])==2,'Unexpected manifest entry list')
    for entry,name in zip(manifest['entries'],('project.json','results.json')):
        shared.exact(entry,('name','bytes','sha256'),'manifest entry')
        shared.require(entry['name']==name and type(entry['bytes']) in (int,float) and entry['bytes']==len(parts[name]) and type(entry['sha256']) is str and re.fullmatch('[0-9a-f]{64}',entry['sha256']) and hashlib.sha256(parts[name]).hexdigest()==entry['sha256'],'Operations SHA-256 or size mismatch')
    document=parse_document(shared.read_json(parts['project.json']));replay=replay_document(document)
    shared.require(shared.results_agree(replay,shared.read_json(parts['results.json'])),'Operations stored results do not reproduce')
    return {'document':document,'replay':replay,'integrity':'CHECKED','resultStatus':'REPRODUCED'}

def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=('inspect','validate','replay','pack'));parser.add_argument('input',type=Path)
    parser.add_argument('--out',type=Path,help='New local output; never overwrites an existing path.')
    args=parser.parse_args(argv)
    try:
        if args.command=='pack':
            shared.require(args.out is not None and args.out.suffix=='.openenviro','Pack requires --out ending in .openenviro')
            output=pack_project(shared.read_json(shared.bounded_file(args.input,shared.MAX_PART)))
            with args.out.open('xb') as f:f.write(output)
            print(json.dumps({'status':'PACKED','bytes':len(output),'sha256':hashlib.sha256(output).hexdigest(),'scope':SCOPE}))
        else:
            checked=inspect_archive(shared.bounded_file(args.input,shared.MAX_BYTES));project=checked['document']['engineering']['project']
            result=checked['replay'] if args.command=='replay' else {'status':'VALID','integrity':checked['integrity'],
                'resultStatus':checked['resultStatus'],'calculationStatus':checked['replay']['status'],'scope':SCOPE,
                'id':project['id'],'title':project['title'],'model':checked['document']['model']}
            output=shared.json_bytes(result)
            if args.out is None:sys.stdout.buffer.write(output)
            else:
                with args.out.open('xb') as f:f.write(output)
        return 0
    except (shared.ArchiveError,OSError,ValueError,OverflowError) as error:
        print(json.dumps({'status':'ERROR','error':str(error)},ensure_ascii=True),file=sys.stderr);return 2

if __name__=='__main__':sys.exit(main())
