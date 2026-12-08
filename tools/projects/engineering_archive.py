#!/usr/bin/env python3
"""Offline inspect/validate/replay/pack of a connected city-landfill-gas archive.

Uses existing Python scientific solvers. Does not extract archives, fetch URLs,
publish files, or restore independent laboratory sessions.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import math
import re
import sys
from dataclasses import asdict
from pathlib import Path
import project_archive as shared
from openenviro.annual_waste import project_landfill_schedule
from openenviro.landfill import (LandfillCapacityYear, LandfillGeometryInput, LandfillSizingInput,
    calculate_landfill_capacity_schedule, calculate_landfill_geometry, calculate_landfill_lifts,
    calculate_landfill_sizing, compare_landfill_sizing_heights)
from openenviro.landfill_phases import (calculate_landfill_phases, landfill_phase_end_years,
    evaluate_landfill_phase_scenario)
from openenviro.landfill_gas import BuswellMaterial, LandfillGasWasteYear
from openenviro.gas_scenario import GasScenarioInput, calculate_gas_scenario
from openenviro.methane import MethaneManagementAssumptions, EnergyRecoveryAssumptions
from openenviro.climate import ClimateAssumptions

MODEL = {'id':'connected-landfill-gas-v1','fingerprint':'sha256:a3e31cc24d638b5d20851fbdffc7d61cdd30cb74fd798074f5ec803fe6fbe9d2'}
SCOPE = 'connected-city-landfill-gas-v1'
TABLES = shared.read_json(Path(__file__).with_name('engineering_tables.json').read_bytes())
LANDFILL = ('compactedDensity','coverFraction','reserveFraction','aspectRatio','dimensionIncrement','maxSiteArea','liftHeight','yearsPerPhase')
GEOMETRY = ('baseLength','baseWidth','height','sideSlope','supportAreaFraction')
STRESS = ('compactedDensity','coverFraction','compostRejectFraction','annualPopulationGrowth')
GAS = ('methanePotential','methaneFraction','decayRate','postClosureYears','collectionStartYear','collectionEndYear','additionalProjectTCO2ePerYear','additionalBaselineTCO2ePerYear')
MANAGEMENT = ('collectionFraction','coverOxidationFraction','energyFractionOfCollected','flareDestructionFraction','energyDestructionFraction')
ENERGY = ('methaneLhvMJPerM3','electricalEfficiency','thermalRecoveryEfficiency','usefulHeatFraction','parasiticFraction','availabilityFraction','methaneDestructionFraction','installedCapacityKW','electricityPricePerMWh','usefulHeatPricePerMWh','variableCostPerGrossMWh','fixedAnnualCost')
CLIMATE = ('methaneDensityKgPerM3','methaneGwp','electricityDisplacementTCO2ePerMWh','heatDisplacementTCO2ePerMWh')
MATERIAL = ('wetMass','moistureFraction','carbonFraction','nitrogenFraction','hydrogenFraction','oxygenFraction','biodegradationFraction')

def finite(value):
    return shared.number(value,-sys.float_info.max,sys.float_info.max)

def picked(value, keys):
    return {key:finite(value[key]) for key in keys}

def numbers(value, keys):
    return picked(shared.exact(value,keys),keys)

def provenance(value):
    shared.exact(value,('status','note'),'provenance')
    shared.require(value['status'] in ('SYNTHETIC','HISTORICAL_REFERENCE','EDITED_ASSUMPTIONS'),'Unsupported provenance status')
    return {'status':value['status'],'note':shared.text(value['note'],'Provenance note',2000)}

def parse_document(value):
    shared.exact(value,('kind','schemaVersion','model','project','landfill','gas','provenance'),'engineering project')
    shared.require(value['kind']=='openenviro-engineering-project' and type(value['schemaVersion']) in (int,float) and value['schemaVersion']==1,'Unsupported engineering version')
    shared.exact(value['model'],('id','fingerprint'),'model')
    shared.require(value['model']==MODEL,'Unsupported engineering numerical source identity')
    l=shared.exact(value['landfill'],(*LANDFILL,'geometry','stress','sizingMode'),'landfill')
    shared.require(l['sizingMode'] in ('manual','automatic'),'Unknown landfill sizing mode')
    landfill={**picked(l,LANDFILL),'geometry':numbers(l['geometry'],GEOMETRY),'stress':numbers(l['stress'],STRESS),'sizingMode':l['sizingMode']}
    shared.number(landfill['yearsPerPhase'],1,2**53-1,True)
    shared.require(landfill['sizingMode']!='automatic' or landfill['geometry']['baseLength']==landfill['geometry']['baseWidth']==1,'Automatic mode requires canonical geometry placeholders')
    g=shared.exact(value['gas'],(*GAS,'materials','potentialMode','management','energy','climate'),'gas')
    shared.require(g['potentialMode'] in ('manual','buswell'),'Unknown gas potential mode')
    shared.require(type(g['materials']) is list and 1<=len(g['materials'])<=20,'Provide one to twenty material rows')
    materials=[]
    for material in g['materials']:
        shared.exact(material,('name',*MATERIAL),'material')
        name=shared.text(material['name'],'Material name',160,False)
        shared.require('\u0085' not in name,'NEL is unsupported in portable material names')
        materials.append({'name':name,**picked(material,MATERIAL)})
    gas={**picked(g,GAS),'materials':materials,'potentialMode':g['potentialMode'],'management':numbers(g['management'],MANAGEMENT),'energy':numbers(g['energy'],ENERGY),'climate':numbers(g['climate'],CLIMATE)}
    shared.number(gas['postClosureYears'],0,200,True)
    for key in ('collectionStartYear','collectionEndYear'):shared.number(gas[key],1,9999,True)
    shared.require(gas['potentialMode']!='buswell' or (gas['methanePotential']==0 and gas['methaneFraction']==.5),'Buswell mode requires canonical manual-potential placeholders')
    shared.require(gas['management']['energyDestructionFraction']==gas['energy']['methaneDestructionFraction'],'One running-engine destruction input is required')
    p=shared.exact(value['provenance'],('landfill','gas'),'provenance groups')
    return {'kind':'openenviro-engineering-project','schemaVersion':1,'model':dict(MODEL),'project':shared.parse_document(value['project']),'landfill':landfill,'gas':gas,'provenance':{key:provenance(p[key]) for key in ('landfill','gas')}}

def snake(key):
    key=key.replace('MWh','MWH')
    key=re.sub(r'(.)([A-Z][a-z]+)',r'\1_\2',key)
    return re.sub(r'([a-z0-9])([A-Z])',r'\1_\2',key).lower()

def camel(key):
    return shared._camel(key).replace('Mwh','MWh').replace('Tco2e','TCO2e')

def native(value):
    if type(value) is list:return [native(v) for v in value]
    if type(value) is dict:return {camel(k):native(v) for k,v in value.items()}
    return value

def kwargs(value):
    return {snake(key):number for key,number in value.items()}

def geometry_input(value):
    return LandfillGeometryInput(**{snake(k):value[k] for k in GEOMETRY})

def landfill_run(settings, projection):
    shared.require(settings['liftHeight']>0,'Lift height must be positive')
    waste=project_landfill_schedule(**kwargs(projection))
    annual=lambda schedule,density,cover:[LandfillCapacityYear(annual_landfill=r.annual_landfill,compacted_density=density,cover_fraction_of_waste_volume=cover,year=r.year) for r in schedule.rows]
    inputs=annual(waste,settings['compactedDensity'],settings['coverFraction'])
    demand=calculate_landfill_capacity_schedule(inputs,settings['reserveFraction'])
    g=settings['geometry']
    sizing=LandfillSizingInput(occupied_volume=demand['occupied_volume'],height=g['height'],side_slope=g['sideSlope'],aspect_ratio=settings['aspectRatio'],reserve_fraction=settings['reserveFraction'],support_area_fraction=g['supportAreaFraction'],dimension_increment=settings['dimensionIncrement'],max_site_area=settings['maxSiteArea'])
    automatic=calculate_landfill_sizing(sizing)
    geometry=automatic['geometry'] if settings['sizingMode']=='automatic' else calculate_landfill_geometry(geometry_input(g))
    actual_geometry=None if geometry is None else geometry_input(native(geometry))
    capacity=calculate_landfill_capacity_schedule(inputs,settings['reserveFraction'],geometry['gross_volume'] if geometry is not None else 0)
    lifts=None if actual_geometry is None else calculate_landfill_lifts(actual_geometry,settings['liftHeight'])
    ends=landfill_phase_end_years(waste.start_year,waste.end_year,int(settings['yearsPerPhase']))
    plan=None if actual_geometry is None else calculate_landfill_phases(actual_geometry,capacity['rows'],ends,settings['reserveFraction'])
    s=settings['stress']
    stress_projection={**projection,'compostRejectFraction':s['compostRejectFraction'],'annualPopulationGrowth':s['annualPopulationGrowth']}
    stress_waste=project_landfill_schedule(**kwargs(stress_projection))
    stress_capacity=calculate_landfill_capacity_schedule(annual(stress_waste,s['compactedDensity'],s['coverFraction']),settings['reserveFraction'],geometry['gross_volume'] if geometry is not None else 0)
    stress=None if plan is None else evaluate_landfill_phase_scenario(plan,stress_capacity['rows'])
    # The existing TypeScript integrated solver always validates these alternatives too.
    compare_landfill_sizing_heights(sizing,sorted({10,15,20,25,30,40,50,g['height']}))
    area=geometry['total_site_area'] if geometry is not None else 0
    return {'waste':waste,'capacity':capacity,'geometry':geometry,'lifts':lifts,'plan':plan,'stress':stress,'totalSiteArea':area,'siteAreaAdequate':area<=settings['maxSiteArea']}

def gas_run(settings, waste):
    args=kwargs({k:v for k,v in settings.items() if k not in ('materials','management','energy','climate')})
    args.update(waste=[LandfillGasWasteYear(year=r.year,annual_landfill=r.annual_landfill) for r in waste.rows],
        materials=[BuswellMaterial(**kwargs({**v,'name':shared.js_trim(v['name'])})) for v in settings['materials']],
        management=MethaneManagementAssumptions(**kwargs(settings['management'])),
        energy=EnergyRecoveryAssumptions(**kwargs(settings['energy'])),
        climate=ClimateAssumptions(**kwargs(settings['climate'])))
    return calculate_gas_scenario(GasScenarioInput(**args))

def table(name,rows):
    spec=TABLES[name];result=[]
    for row in rows:
        values=[row[column] for column in spec['columns']]
        shared.require(all(v is None or type(v) is bool or type(v) in (int,float) and math.isfinite(v) for v in values),'Invalid replay table value')
        result.append(values)
    return {'columns':list(spec['columns']),'units':list(spec['units']),'rows':result}

def snapshot(document,city,l,g):
    capacity=native({k:v for k,v in l['capacity'].items() if k!='rows'})
    generation=native({k:v for k,v in g['gas'].items() if k not in ('rows','peak')})
    peak=g['gas']['peak'];plan=l['plan'];stress=l['stress'];settings=document['gas']
    warnings=['OPEN_REFERENCE_DISCREPANCY']
    if document['project']['parameters']['daysInYear']['value']!=365:warnings.append('NONSTANDARD_REPRESENTED_DAYS')
    if not capacity['capacityAdequate']:warnings.append('LANDFILL_CAPACITY_SHORTFALL')
    if not capacity['targetAdequate']:warnings.append('LANDFILL_RESERVE_SHORTFALL')
    if l['siteAreaAdequate'] is False:warnings.append('SITE_AREA_SHORTFALL')
    if stress is not None and stress['capacity_adequate'] is False:warnings.append('FIXED_PHASE_STRESS_SHORTFALL')
    if settings['potentialMode']=='manual' and settings['methanePotential']>(g['potential']['methane_potential'] or 0)+1e-8:warnings.append('MANUAL_L0_ABOVE_BUSWELL')
    if settings['collectionStartYear']>g['gas']['end_year'] or settings['collectionEndYear']<g['gas']['start_year']:warnings.append('COLLECTION_OUTSIDE_HORIZON')
    if g['gas']['end_year']==g['gas']['closure_year']:warnings.append('NO_POST_CLOSURE')
    if settings['potentialMode']=='buswell' and g['potential']['methane_fraction'] is None:warnings.append('NO_BUSWELL_GAS')
    merged=[{**native(r['gas']),**native(r['energy']),**native(r['climate']),**native(r['management']),'methaneReroutedToFlare':r['methane_rerouted_to_flare']} for r in g['rows']]
    return {'summary':{
        'city':{**city['summary'],'designYear':document['project']['parameters']['designYear']['value'],'startYear':l['waste'].start_year,'endYear':l['waste'].end_year},
        'landfill':{**capacity,'totalSiteArea':l['totalSiteArea'],'siteAreaAdequate':l['siteAreaAdequate'],'liftCount':l['lifts']['count'] if l['lifts'] else 0,'phaseCapacityAdequate':None if plan is None else plan['capacity_adequate'],'phaseTargetAdequate':None if plan is None else plan['target_adequate'],'stressCapacityAdequate':None if stress is None else stress['capacity_adequate'],'stressTargetAdequate':None if stress is None else stress['target_adequate'],'stressFirstShortfallYear':None if stress is None else stress['first_shortfall_year']},
        'gas':{**generation,'peakYear':None if peak is None else peak['year'],'peakTotalGasVolume':0 if peak is None else peak['total_gas_volume'],'energyTotals':native(g['energy']['totals']),'climateTotals':native(g['climate']['totals'])}},
        'geometry':native(l['geometry']),
        'tables':{'waste':table('waste',[native(asdict(r)) for r in l['waste'].rows]),'landfill':table('landfill',native(l['capacity']['rows'])),'phases':table('phases',[] if plan is None else native(plan['rows'])),'stress':table('stress',[] if stress is None else native(stress['rows'])),'gas':table('gas',merged)},'warnings':warnings}

def replay_document(value):
    document=parse_document(value);city=shared.replay_document(document['project'])
    blocked=lambda status,section,code:{'status':status,'issues':[{'section':section,'code':code}],'result':None}
    if city['status']!='READY':return blocked(city['status'],'project','MISSING_INPUT' if city['status']=='MISSING_INPUT' else 'INVALID_INPUT')
    try:l=landfill_run(document['landfill'],city['scenario']['projection'])
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('INVALID','landfill','CALCULATION')
    try:g=gas_run(document['gas'],l['waste'])
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('INVALID','gas','CALCULATION')
    try:
        result=snapshot(document,city,l,g)
        shared.json_bytes(result)
        return {'status':'READY','issues':[],'result':result}
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('INVALID','gas','CALCULATION')

def pack_project(value):
    document=parse_document(value);project=shared.json_bytes(document);results=shared.json_bytes(replay_document(document))
    manifest={'format':'openenviro-project-archive','version':2,'scope':SCOPE,'encoding':'UTF-8','compression':'STORE','resultPolicy':{'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'entries':[{'name':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()} for name,data in (('project.json',project),('results.json',results))]}
    return shared.encode_zip({'manifest.json':shared.json_bytes(manifest),'project.json':project,'results.json':results})

def inspect_archive(data):
    parts=shared.decode_zip(data);manifest=shared.read_json(parts['manifest.json'])
    shared.exact(manifest,('format','version','scope','encoding','compression','resultPolicy','entries'),'manifest')
    shared.require(manifest['format']=='openenviro-project-archive' and type(manifest['version']) in (int,float) and manifest['version']==2 and manifest['scope']==SCOPE and manifest['encoding']=='UTF-8' and manifest['compression']=='STORE','Unsupported engineering archive format')
    shared.exact(manifest['resultPolicy'],('absoluteTolerance','relativeTolerance'),'tolerance')
    shared.require(manifest['resultPolicy']=={'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'Unsupported engineering replay tolerance')
    shared.require(type(manifest['entries']) is list and len(manifest['entries'])==2,'Unexpected manifest entry list')
    for entry,name in zip(manifest['entries'],('project.json','results.json')):
        shared.exact(entry,('name','bytes','sha256'),'manifest entry')
        shared.require(entry['name']==name and type(entry['bytes']) in (int,float) and entry['bytes']==len(parts[name]) and type(entry['sha256']) is str and re.fullmatch('[0-9a-f]{64}',entry['sha256']) and hashlib.sha256(parts[name]).hexdigest()==entry['sha256'],'Engineering SHA-256 or size mismatch')
    document=parse_document(shared.read_json(parts['project.json']));replay=replay_document(document)
    shared.require(shared.results_agree(replay,shared.read_json(parts['results.json'])),'Engineering stored results do not reproduce')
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
            checked=inspect_archive(shared.bounded_file(args.input,shared.MAX_BYTES))
            result=checked['replay'] if args.command=='replay' else {'status':'VALID','integrity':checked['integrity'],'resultStatus':checked['resultStatus'],'calculationStatus':checked['replay']['status'],'scope':SCOPE,'id':checked['document']['project']['id'],'title':checked['document']['project']['title'],'model':checked['document']['model']}
            output=shared.json_bytes(result)
            if args.out is None:sys.stdout.buffer.write(output)
            else:
                with args.out.open('xb') as f:f.write(output)
        return 0
    except (shared.ArchiveError,OSError,ValueError,OverflowError) as error:
        print(json.dumps({'status':'ERROR','error':str(error)},ensure_ascii=True),file=sys.stderr);return 2

if __name__=='__main__':sys.exit(main())
