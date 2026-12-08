#!/usr/bin/env python3
"""Offline V4 transport archives. Independent routes are not additive municipal streams."""
from __future__ import annotations
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path
import operations_archive as operations
import engineering_archive as engine
import project_archive as shared
from openenviro.fleet import HCSInput, SCSInput, TransferInput, calculate_hcs, calculate_scs, calculate_transfer

CONTRACT=shared.read_json(Path(__file__).with_name('transport_contract.json').read_bytes())
MODEL=CONTRACT['model']
SCOPE='connected-city-transport-v1'
MODES=('hcs','scs','transfer')
STREAMS=tuple(CONTRACT['loadStreams'])
INPUT_FIELDS=CONTRACT['inputFields']
FLOW_FIELDS=CONTRACT['flowFields']

def parse_load(value):
    shared.require(type(value) is dict and 'kind' in value,'Load object required')
    if value['kind']=='manual':
        shared.exact(value,('kind',),'manual load')
        return {'kind':'manual'}
    shared.exact(value,('kind','stream','share'),'stream load')
    shared.require(value['kind']=='stream' and type(value['stream']) is str and value['stream'] in STREAMS,'Unknown stream source')
    share=engine.finite(value['share'])
    shared.require(0<=share<=1,'Invalid load share')
    return {'kind':'stream','stream':value['stream'],'share':share}

def parse_route(mode,value):
    shared.exact(value,('input','load'),'route')
    load=parse_load(value['load'])
    inputs=engine.numbers(value['input'],tuple(INPUT_FIELDS[mode]))
    shared.require(load['kind']=='manual' or inputs['dailyWaste']==0,'Bound route requires zero inactive manual load')
    return {'input':inputs,'load':load}

def parse_document(value):
    shared.exact(value,('kind','schemaVersion','model','operations','routes','provenance'),'transport project')
    shared.require(value['kind']=='openenviro-transport-project' and type(value['schemaVersion']) in (int,float) and value['schemaVersion']==1,'Unsupported transport version')
    shared.exact(value['model'],('id','fingerprint'),'model')
    shared.require(value['model']==MODEL,'Unsupported transport model identity')
    shared.exact(value['routes'],MODES,'routes');shared.exact(value['provenance'],MODES,'provenance')
    return {'kind':'openenviro-transport-project','schemaVersion':1,'model':dict(MODEL),
            'operations':operations.parse_document(value['operations']),
            'routes':{mode:parse_route(mode,value['routes'][mode]) for mode in MODES},
            'provenance':{mode:engine.provenance(value['provenance'][mode]) for mode in MODES}}

def load_sources(result):
    f=result['flows']
    return dict(zip(STREAMS,(f['generated'],f['residual'],f['compostAllocated'],f['directLandfill'],f['landfill'],f['fleetTransferLoad'])))

def resolve_load(value,manual,sources):
    load=parse_load(value)
    if load['kind']=='manual':mass=engine.finite(manual)
    else:
        source=sources.get(load['stream'])
        shared.require(source is not None,'Bound stream is unavailable')
        source=engine.finite(source)
        shared.require(source>=0,'Negative source')
        mass=source*load['share']
    shared.require(math.isfinite(mass) and mass>=0,'Invalid route service load')
    return 0 if mass==0 else mass

def route_run(mode,settings,sources):
    route=parse_route(mode,settings)
    inputs={**route['input'],'dailyWaste':resolve_load(route['load'],route['input']['dailyWaste'],sources)}
    model,calculate={'hcs':(HCSInput,calculate_hcs),'scs':(SCSInput,calculate_scs),'transfer':(TransferInput,calculate_transfer)}[mode]
    result=operations.native(calculate(model(**engine.kwargs(inputs))))
    if mode=='scs':
        shared.require(all(type(result[k]) is int and abs(result[k])<=2**53-1 for k in ('volumeLimit','massLimit')),'SCS capacity count exceeds limits')
    answer={'effectiveInput':inputs,'result':result}
    shared.json_bytes(answer)
    return answer

def flow_catalog(result):
    return [{'id':identity,'scope':scope,'role':role,'unit':'t/day','value':result['flows'][field],
             'availability':'NOT_CALCULATED' if result['flows'][field] is None else 'CALCULATED',
             'sourceField':field} for identity,scope,role,field in FLOW_FIELDS]

def replay_document(value):
    document=parse_document(value);base=operations.replay_document(document['operations'])
    if base['status']!='READY':return {'status':base['status'],'issues':[dict(i) for i in base['issues']],'result':None}
    result=base['result'];sources=load_sources(result);routes={}
    for mode in MODES:
        try:routes[mode]=route_run(mode,document['routes'][mode],sources)
        except (ValueError,OverflowError,ZeroDivisionError):
            return {'status':'INVALID','issues':[{'section':mode,'code':'CALCULATION'}],'result':None}
    warnings=[*result['warnings'],'INDEPENDENT_ROUTES_NOT_ADDITIVE','SERVICE_FLOWS_OVERLAP_DESTINATIONS','COMPOST_PROCESS_SEPARATE_FROM_MUNICIPAL_LEDGER']
    for mode in MODES:
        if not routes[mode]['result']['feasible']:warnings.append('INDEPENDENT_'+mode.upper()+'_INFEASIBLE')
    replay={'status':'READY','issues':[],'result':{'operations':result,'designYear':result['designYear'],'representedDays':result['flows']['representedDays'],'flowCatalog':flow_catalog(result),'routes':routes,'warnings':warnings}}
    shared.json_bytes(replay)
    return replay

def pack_project(value):
    document=parse_document(value);project=shared.json_bytes(document);results=shared.json_bytes(replay_document(document))
    manifest={'format':'openenviro-project-archive','version':4,'scope':SCOPE,'encoding':'UTF-8','compression':'STORE',
              'resultPolicy':{'absoluteTolerance':1e-7,'relativeTolerance':1e-10},
              'entries':[{'name':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()} for name,data in (('project.json',project),('results.json',results))]}
    return shared.encode_zip({'manifest.json':shared.json_bytes(manifest),'project.json':project,'results.json':results})

def inspect_archive(data):
    parts=shared.decode_zip(data);m=shared.read_json(parts['manifest.json'])
    shared.exact(m,('format','version','scope','encoding','compression','resultPolicy','entries'),'manifest')
    shared.require(m['format']=='openenviro-project-archive' and type(m['version']) in (int,float) and m['version']==4 and m['scope']==SCOPE and m['encoding']=='UTF-8' and m['compression']=='STORE','Unsupported transport archive')
    shared.exact(m['resultPolicy'],('absoluteTolerance','relativeTolerance'),'replay policy')
    shared.require(all(type(m['resultPolicy'][k]) in (int,float) for k in ('absoluteTolerance','relativeTolerance')) and m['resultPolicy']=={'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'Unsupported replay tolerances')
    shared.require(type(m['entries']) is list and len(m['entries'])==2,'Invalid entry list')
    for entry,name in zip(m['entries'],('project.json','results.json')):
        shared.exact(entry,('name','bytes','sha256'),'entry')
        shared.require(entry['name']==name and type(entry['bytes']) in (int,float) and entry['bytes']==len(parts[name]) and type(entry['sha256']) is str and entry['sha256']==hashlib.sha256(parts[name]).hexdigest(),'Transport SHA-256/size mismatch')
    document=parse_document(shared.read_json(parts['project.json']));replay=replay_document(document)
    shared.require(shared.results_agree(replay,shared.read_json(parts['results.json'])),'Stored transport results do not reproduce')
    return {'document':document,'replay':replay,'integrity':'CHECKED','resultStatus':'REPRODUCED'}

def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=('inspect','validate','replay','pack'))
    parser.add_argument('input',type=Path)
    parser.add_argument('--out',type=Path,help='New local output; never overwrites an existing path.')
    args=parser.parse_args(argv)
    try:
        if args.command=='pack':
            shared.require(args.out is not None and args.out.suffix=='.openenviro','Pack requires --out ending in .openenviro')
            output=pack_project(shared.read_json(shared.bounded_file(args.input,shared.MAX_PART)))
            with args.out.open('xb') as handle:handle.write(output)
            print(json.dumps({'status':'PACKED','bytes':len(output),'sha256':hashlib.sha256(output).hexdigest(),'scope':SCOPE}))
        else:
            checked=inspect_archive(shared.bounded_file(args.input,shared.MAX_BYTES))
            project=checked['document']['operations']['engineering']['project']
            result=checked['replay'] if args.command=='replay' else {'status':'VALID','integrity':checked['integrity'],
                'resultStatus':checked['resultStatus'],'calculationStatus':checked['replay']['status'],'scope':SCOPE,
                'id':project['id'],'title':project['title'],'model':checked['document']['model']}
            output=shared.json_bytes(result)
            if args.out is None:sys.stdout.buffer.write(output)
            else:
                with args.out.open('xb') as handle:handle.write(output)
        return 0
    except (shared.ArchiveError,OSError,ValueError,OverflowError) as error:
        print(json.dumps({'status':'ERROR','error':str(error)},ensure_ascii=True),file=sys.stderr)
        return 2

if __name__=='__main__':sys.exit(main())
