#!/usr/bin/env python3
"""Offline V5 selected-material archives; old SDK and transport contracts are unchanged."""
from pathlib import Path
import argparse
import hashlib
import json
import sys
import project_archive as shared
import engineering_archive as engine
import transport_archive as transport
import material_models as models

CONTRACT=shared.read_json(Path(__file__).with_name('material_contract.json').read_bytes())
MODEL=CONTRACT['model'];SCOPE='connected-city-material-v1';STAGES=('physical','elemental','biodegradability')

def name(value):
    value=shared.text(value,'Material name',160,False);shared.require('\u0085' not in value,'NEL is not portable in component names');return value

def rows(value):
    shared.require(type(value) is list and 1<=len(value)<=CONTRACT['maximumComponents'],'Expected one to thirty components')
    return value

def parse_load(value):
    load=transport.parse_load(value);shared.require(load['kind']=='stream','An explicit material stream is required');return load

def parse_settings(value):
    shared.exact(value,STAGES,'material settings');p=shared.exact(value['physical'],('load','components'),'physical');e=shared.exact(value['elemental'],('reference','components'),'elemental');b=shared.exact(value['biodegradability'],('components',),'biodegradability')
    shared.require(e['reference'] in models.ELEMENTS,'Invalid reference element')
    physical=[];elemental=[];bio=[]
    for row in rows(p['components']):
        shared.exact(row,('name','fraction','moistureFraction'),'physical component');physical.append({'name':name(row['name']),'fraction':engine.finite(row['fraction']),'moistureFraction':engine.finite(row['moistureFraction'])})
    for row in rows(e['components']):
        shared.exact(row,('name','fractions'),'elemental component');elemental.append({'name':name(row['name']),'fractions':engine.numbers(row['fractions'],models.ELEMENTS)})
    for row in rows(b['components']):
        shared.exact(row,('name','biodegradableFraction'),'biodegradability component');bio.append({'name':name(row['name']),'biodegradableFraction':engine.finite(row['biodegradableFraction'])})
    expected=[r['name'] for r in physical]
    shared.require([r['name'] for r in elemental]==expected and [r['name'] for r in bio]==expected,'Exact ordered component-name correspondence is required')
    return {'physical':{'load':parse_load(p['load']),'components':physical},'elemental':{'reference':e['reference'],'components':elemental},'biodegradability':{'components':bio}}

def parse_document(value):
    shared.exact(value,('kind','schemaVersion','model','transport',*STAGES,'provenance'),'material project')
    shared.require(value['kind']=='openenviro-material-project' and type(value['schemaVersion']) in (int,float) and value['schemaVersion']==1,'Unsupported material version')
    shared.exact(value['model'],('id','fingerprint'),'model');shared.require(value['model']==MODEL,'Unsupported material model identity');shared.exact(value['provenance'],STAGES,'provenance')
    return {'kind':'openenviro-material-project','schemaVersion':1,'model':dict(MODEL),'transport':transport.parse_document(value['transport']),
            **parse_settings({key:value[key] for key in STAGES}),'provenance':{key:engine.provenance(value['provenance'][key]) for key in STAGES}}

def replay_characterization(value,sources):
    d=parse_settings(value);load=d['physical']['load']
    def blocked(section):return {'status':'INVALID','issues':[{'section':section,'code':'CALCULATION'}],'result':None}
    try:
        available=transport.resolve_load({**load,'share':1},0,sources);effective=transport.resolve_load(load,0,sources)
        source={'stream':load['stream'],'share':load['share'],'availableWetMass':available,'effectiveWetMass':effective,'unit':'t/day'}
        physical=models.characterize_waste(effective,d['physical']['components'])
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('physical')
    try:elemental=models.analyze_elemental([{**r,'dryMass':physical['components'][i]['dryMass']} for i,r in enumerate(d['elemental']['components'])],d['elemental']['reference'])
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('elemental')
    try:bio=models.analyze_biodegradability([{**r,'dryMass':physical['components'][i]['dryMass']} for i,r in enumerate(d['biodegradability']['components'])])
    except (ValueError,OverflowError,ZeroDivisionError):return blocked('biodegradability')
    streams=[]
    for i,r in enumerate(physical['components']):streams.append({'name':r['name'],'source':source['stream'],'scope':'selected-material','unit':'t/day','wetMass':r['wetMass'],'waterMass':r['waterMass'],'dryMass':r['dryMass'],'elementMasses':dict(elemental['components'][i]['elementMasses']),'uncharacterizedDryMass':elemental['components'][i]['uncharacterizedDryMass'],'biodegradableDryMass':bio['components'][i]['biodegradableDryMass'],'remainingDryMass':bio['components'][i]['remainingDryMass']})
    warnings=['SELECTED_COMPOSITION_NOT_DOWNSTREAM_ROUTING','ELEMENTAL_AND_BIODEGRADABLE_ARE_PARALLEL_DRY_MASS_VIEWS','BIODEGRADABILITY_IS_NOT_KINETICS_OR_METHANE_YIELD','CHARACTERIZATION_NOT_APPLIED_TO_GAS_OR_COMPOST']
    if elemental['uncharacterizedDryMass']>0:warnings.append('UNCHARACTERIZED_DRY_MASS_RETAINED')
    if elemental['moleRatios'] is None:warnings.append('REFERENCE_ELEMENT_ABSENT')
    if elemental['carbonNitrogenRatio'] is None:warnings.append('NITROGEN_ABSENT')
    if source['effectiveWetMass']==0:warnings.append('ZERO_SELECTED_MATERIAL_LOAD')
    if source['stream']=='fleet.transferLoad':warnings.append('MATERIAL_SERVICE_LOAD_OVERLAPS_MUNICIPAL_MASS')
    return {'status':'READY','issues':[],'result':{'source':source,'physical':physical,'elemental':elemental,'biodegradability':bio,'streams':streams,'warnings':warnings}}

def replay_document(value):
    d=parse_document(value);base=transport.replay_document(d['transport'])
    if base['status']!='READY':return {'status':base['status'],'issues':[dict(i) for i in base['issues']],'result':None}
    t=base['result'];r=replay_characterization({key:d[key] for key in STAGES},transport.load_sources(t['operations']))
    if r['status']!='READY':return r
    result={'transport':t,'designYear':t['designYear'],'representedDays':t['representedDays'],**r['result'],'warnings':[*t['warnings'],*r['result']['warnings']]}
    shared.json_bytes(result)
    return {'status':'READY','issues':[],'result':result}

def pack_project(value):
    document=parse_document(value);project=shared.json_bytes(document);results=shared.json_bytes(replay_document(document))
    manifest={'format':'openenviro-project-archive','version':5,'scope':SCOPE,'encoding':'UTF-8','compression':'STORE','resultPolicy':{'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'entries':[{'name':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()} for name,data in (('project.json',project),('results.json',results))]}
    return shared.encode_zip({'manifest.json':shared.json_bytes(manifest),'project.json':project,'results.json':results})

def inspect_archive(data):
    parts=shared.decode_zip(data);m=shared.read_json(parts['manifest.json']);shared.exact(m,('format','version','scope','encoding','compression','resultPolicy','entries'),'manifest')
    shared.require(m['format']=='openenviro-project-archive' and type(m['version']) in (int,float) and m['version']==5 and m['scope']==SCOPE and m['encoding']=='UTF-8' and m['compression']=='STORE','Unsupported material archive')
    shared.exact(m['resultPolicy'],('absoluteTolerance','relativeTolerance'),'policy');shared.require(m['resultPolicy']=={'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'Unsupported replay tolerances');shared.require(type(m['entries']) is list and len(m['entries'])==2,'Invalid entry list')
    for entry,name in zip(m['entries'],('project.json','results.json')):
        shared.exact(entry,('name','bytes','sha256'),'entry');shared.require(entry['name']==name and type(entry['bytes']) in (int,float) and entry['bytes']==len(parts[name]) and type(entry['sha256']) is str and entry['sha256']==hashlib.sha256(parts[name]).hexdigest(),'Material SHA-256/size mismatch')
    document=parse_document(shared.read_json(parts['project.json']));replay=replay_document(document);shared.require(shared.results_agree(replay,shared.read_json(parts['results.json'])),'Stored material results do not reproduce')
    return {'document':document,'replay':replay,'integrity':'CHECKED','resultStatus':'REPRODUCED'}

def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('command',choices=('inspect','validate','replay','pack'));parser.add_argument('input',type=Path);parser.add_argument('--out',type=Path,help='New local output; never overwrites an existing path.');args=parser.parse_args(argv)
    try:
        if args.command=='pack':
            shared.require(args.out is not None and args.out.suffix=='.openenviro','Pack requires --out ending in .openenviro');output=pack_project(shared.read_json(shared.bounded_file(args.input,shared.MAX_PART)))
            with args.out.open('xb') as f:f.write(output)
            print(json.dumps({'status':'PACKED','bytes':len(output),'sha256':hashlib.sha256(output).hexdigest(),'scope':SCOPE}))
        else:
            checked=inspect_archive(shared.bounded_file(args.input,shared.MAX_BYTES));project=checked['document']['transport']['operations']['engineering']['project'];result=checked['replay'] if args.command=='replay' else {'status':'VALID','integrity':checked['integrity'],'resultStatus':checked['resultStatus'],'calculationStatus':checked['replay']['status'],'scope':SCOPE,'id':project['id'],'title':project['title'],'model':checked['document']['model']};output=shared.json_bytes(result)
            if args.out is None:sys.stdout.buffer.write(output)
            else:
                with args.out.open('xb') as f:f.write(output)
        return 0
    except (OSError,ValueError,OverflowError) as error:print(json.dumps({'status':'ERROR','error':str(error)},ensure_ascii=True),file=sys.stderr);return 2

if __name__=='__main__':sys.exit(main())
