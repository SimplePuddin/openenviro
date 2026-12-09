#!/usr/bin/env python3
"""Independent V8 replay. Reuses V7 and actual accepted Python AD solvers.
No extracted files, network, input defaults, or implicit routing changes."""
import argparse
import hashlib
import json
import sys
from pathlib import Path
import project_archive as shared
import mrf_archive as mrf
from openenviro.anaerobic_digestion import calculate_anaerobic_digestion
from openenviro.ad_mrf_link import calculate_ad_from_mrf

CONTRACT=shared.read_json(Path(__file__).with_name('ad_contract.json').read_bytes())
MODEL=CONTRACT['model']
SCOPE='connected-city-ad-v1'


def parse_document(value):
    value=shared.read_json(shared.json_bytes(value))
    shared.exact(value,('kind','schemaVersion','model','mrf','ad','provenance'),'AD project')
    shared.require(value['kind']=='openenviro-ad-project' and type(value['schemaVersion']) in (int,float) and value['schemaVersion']==1 and value['model']==MODEL,'Unsupported AD document/model')
    base=mrf.parse_document(value['mrf'])
    p=shared.exact(value['provenance'],('ad',),'AD provenance')['ad']
    shared.exact(p,('status','note'),'AD declaration')
    shared.require(p['status'] in ('SYNTHETIC','EDITED_ASSUMPTIONS','HISTORICAL_REFERENCE'),'Invalid AD provenance')
    shared.text(p['note'],'AD provenance note',2000)
    ad=value['ad']
    if ad is not None:
        shared.require(type(ad) is dict and 'kind' in ad,'Explicit AD source required')
        if ad['kind']=='manual':
            shared.exact(ad,('kind','input'),'Manual AD')
            shared.require(type(ad['input']) is dict,'AD input object required')
        elif ad['kind']=='mrf-terminal':
            shared.exact(ad,('kind','streamKey','declarations','settings'),'Linked AD')
            shared.text(ad['streamKey'],'Terminal key',1024,False)
            shared.require(type(ad['declarations']) is list and 1<=len(ad['declarations'])<=30 and type(ad['settings']) is dict,'Invalid terminal selection')
        else:raise shared.ArchiveError('Unknown AD source')
    return {'kind':'openenviro-ad-project','schemaVersion':1,'model':dict(MODEL),'mrf':base,'ad':ad,'provenance':{'ad':p}}


def replay_document(value):
    doc=parse_document(value);base=mrf.replay_document(doc['mrf']);scopes={'mrf':base['status'],'ad':'BLOCKED'}
    if base['status']!='READY':return {'status':base['status'],'issues':base['issues'],'scopes':scopes,'result':None}
    def blocked(status,code,path):return {'status':status,'issues':[*base['issues'],{'section':'ad','code':code,'path':path}],'scopes':{**scopes,'ad':status},'result':None}
    ad=doc['ad']
    if ad is None:return blocked('MISSING_INPUT','MISSING_INPUT','ad')
    process=base['result']['process'];link=None
    try:
        if ad['kind']=='manual':result=calculate_anaerobic_digestion(ad['input'])
        else:
            terminal=next((s for s in process['terminalStreams'] if s['key']==ad['streamKey']),None)
            if terminal is None:return blocked('INVALID','SOURCE_UNAVAILABLE','ad.streamKey')
            process_input={'periodDays':process['periodDays'],'components':process['stages'][0]['feedComponents'],'stages':doc['mrf']['mrf']['stages']}
            link=calculate_ad_from_mrf({'process':process_input,'streamKey':ad['streamKey'],'declarations':ad['declarations'],'settings':ad['settings']})
            if any(a['routedWetKgPerDay']>0 for a in link['allocations']):
                land=doc['mrf']['mrf']['landfill'];revenue=base['result']['revenue']
                if (land is not None and any(r['key']==terminal['key'] and r['destination']=='landfill' for r in land['routes'])) or (terminal['kind']=='product' and revenue is not None and any(p['productId']==terminal['id'] and p['marketedWetMass']>0 for p in revenue['products'])):
                    return blocked('INVALID','ROUTING_CONFLICT','ad.streamKey')
            result=link['result']
    except (ValueError,TypeError,OverflowError,ZeroDivisionError,KeyError):return blocked('INVALID','CALCULATION','ad')
    warnings=list(dict.fromkeys([*base['result']['warnings'],*result['warnings'],*(link['warnings'] if link else []),'AD_CONCEPTUAL_STEADY_DAILY_SCREENING_ONLY','NO_AD_ANNUALIZATION_OR_MUNICIPAL_DIVERSION_CREDIT','NO_DIGESTATE_DOWNSTREAM_OR_COMBINED_ENERGY_REVENUE',*(['AD_MANUAL_FEED_NOT_CONNECTED_TO_CITY_MASS'] if ad['kind']=='manual' else [])]))
    return {'status':'READY','issues':base['issues'],'scopes':{**scopes,'ad':'READY'},'result':{'mrf':base['result'],'ad':{'source':ad['kind'],'result':result,'link':link},'warnings':warnings}}


def pack_project(value):
    document=parse_document(value);project=shared.json_bytes(document);results=shared.json_bytes(replay_document(document))
    manifest={'format':'openenviro-project-archive','version':8,'scope':SCOPE,'encoding':'UTF-8','compression':'STORE','resultPolicy':{'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'entries':[{'name':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()} for name,data in (('project.json',project),('results.json',results))]}
    return shared.encode_zip({'manifest.json':shared.json_bytes(manifest),'project.json':project,'results.json':results})


def inspect_archive(data):
    parts=shared.decode_zip(data);manifest=shared.read_json(parts['manifest.json'])
    shared.exact(manifest,('format','version','scope','encoding','compression','resultPolicy','entries'),'manifest')
    shared.require(manifest['format']=='openenviro-project-archive' and type(manifest['version']) in (int,float) and manifest['version']==8 and manifest['scope']==SCOPE and manifest['encoding']=='UTF-8' and manifest['compression']=='STORE' and manifest['resultPolicy']=={'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'Unsupported AD archive')
    shared.require(type(manifest['entries']) is list and len(manifest['entries'])==2,'Invalid entry list')
    for entry,name in zip(manifest['entries'],('project.json','results.json')):
        shared.exact(entry,('name','bytes','sha256'),'entry');shared.require(entry['name']==name and type(entry['bytes']) in (int,float) and entry['bytes']==len(parts[name]) and entry['sha256']==hashlib.sha256(parts[name]).hexdigest(),'AD SHA-256/size mismatch')
    document=parse_document(shared.read_json(parts['project.json']));replay=replay_document(document)
    shared.require(shared.results_agree(replay,shared.read_json(parts['results.json'])),'Stored AD results do not reproduce')
    return {'document':document,'replay':replay,'integrity':'CHECKED','resultStatus':'REPRODUCED'}


def inspect_connected_archive(data):
    import engineering_archive, operations_archive, transport_archive, material_archive, water_archive
    manifest=shared.read_json(shared.decode_zip(data)['manifest.json'])
    shared.exact(manifest,('format','version','scope','encoding','compression','resultPolicy','entries'),'manifest')
    readers={1:('project',shared.inspect_archive),2:('engineering',engineering_archive.inspect_archive),3:('operations',operations_archive.inspect_archive),4:('transport',transport_archive.inspect_archive),5:('material',material_archive.inspect_archive),6:('water',water_archive.inspect_archive),7:('mrf',mrf.inspect_archive),8:('ad',inspect_archive)}
    version=manifest['version']
    shared.require(type(version) in (int,float) and version in readers,'Unsupported project archive version')
    kind,reader=readers[version]
    return {'kind':kind,**reader(data)}


def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=('inspect','replay','pack','attach','validate'))
    parser.add_argument('input',type=Path)
    parser.add_argument('--settings',type=Path,help='Explicit {ad,provenance} JSON; attach only')
    parser.add_argument('--out',type=Path,help='New local output only; no overwrite')
    parser.add_argument('--allow-draft',action='store_true',help='Allow MISSING_INPUT, never INVALID, on pack/attach')
    a=parser.parse_args(argv)
    try:
        shared.require((a.command=='attach')==(a.settings is not None),'Attach requires exactly one settings file')
        packing=a.command in ('pack','attach')
        shared.require(packing or not a.allow_draft,'Draft flag is only for pack/attach')
        if packing:
            shared.require(a.out is not None and a.out.suffix=='.openenviro','Pack/attach requires explicit new .openenviro output')
            if a.command=='attach':
                base=mrf.inspect_archive(shared.bounded_file(a.input,shared.MAX_BYTES))['document']
                settings=shared.read_json(shared.bounded_file(a.settings,shared.MAX_PART))
                shared.exact(settings,('ad','provenance'),'AD attachment')
                document=parse_document({'kind':'openenviro-ad-project','schemaVersion':1,'model':MODEL,'mrf':base,**settings})
            else:document=parse_document(shared.read_json(shared.bounded_file(a.input,shared.MAX_PART)))
            replay=replay_document(document)
            shared.require(replay['status']=='READY' or (a.allow_draft and replay['status']=='MISSING_INPUT'),'Project is not ready; invalid projects cannot be exported by CLI')
            data=pack_project(document)
        elif a.command=='validate':
            document=parse_document(shared.read_json(shared.bounded_file(a.input,shared.MAX_PART)))
            replay=replay_document(document);data=shared.json_bytes({k:replay[k] for k in ('status','scopes','issues')})
        else:
            item=inspect_connected_archive(shared.bounded_file(a.input,shared.MAX_BYTES));data=shared.json_bytes(item if a.command=='inspect' else item['replay'])
        if a.out is not None:
            with a.out.open('xb') as f:f.write(data)
            print(json.dumps({'status':'WRITTEN','bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}))
        else:sys.stdout.buffer.write(data)
        return 0
    except (ValueError,OSError,TypeError,OverflowError,KeyError) as exc:print(json.dumps({'status':'ERROR','error':str(exc)[:1000]},ensure_ascii=True),file=sys.stderr);return 2

if __name__=='__main__':sys.exit(main())
