#!/usr/bin/env python3
"""Independent V9 project replay. Only explicit V7/V8 inputs, no live writeback."""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path
import ad_archive as ad
import mrf_archive as mrf
import project_archive as shared
from openenviro.waste_to_energy import calculate_waste_to_energy

CONTRACT=shared.read_json(Path(__file__).with_name('wte_contract.json').read_bytes())
MODEL=CONTRACT['model']
SCOPE='connected-city-wte-v1'


def parse_document(value):
    doc=shared.read_json(shared.json_bytes(value))
    shared.exact(doc,('kind','schemaVersion','model','base','wte','provenance'),'WtE project')
    shared.require(doc['kind']=='openenviro-wte-project' and type(doc['schemaVersion']) in (int,float) and doc['schemaVersion']==1 and doc['model']==MODEL,'Unsupported WtE document/model')
    base=shared.exact(doc['base'],('kind','document'),'WtE base')
    shared.require(base['kind'] in ('mrf','ad'),'V7 or V8 base required')
    base={'kind':base['kind'],'document':(ad if base['kind']=='ad' else mrf).parse_document(base['document'])}
    provenance=shared.exact(doc['provenance'],('wte',),'WtE provenance')
    p=shared.exact(provenance['wte'],('status','note'),'WtE declaration')
    shared.require(p['status'] in ('SYNTHETIC','EDITED_ASSUMPTIONS','HISTORICAL_REFERENCE'),'Invalid WtE provenance')
    shared.text(p['note'],'WtE note',2000)
    wte=doc['wte']
    if wte is not None:
        shared.require(type(wte) is dict and 'kind' in wte,'Explicit WtE source required')
        if wte['kind']=='manual':
            shared.exact(wte,('kind','input'),'Manual WtE');shared.require(type(wte['input']) is dict,'Input required')
        elif wte['kind']=='mrf-terminal':
            shared.exact(wte,('kind','streamKey','declarations','settings'),'Linked WtE');shared.text(wte['streamKey'],'Terminal key',1024,False)
            shared.require(type(wte['declarations']) is list and 1<=len(wte['declarations'])<=30 and type(wte['settings']) is dict,'Explicit linked settings required')
        else:raise shared.ArchiveError('Unknown WtE source')
    return {'kind':'openenviro-wte-project','schemaVersion':1,'model':dict(MODEL),'base':base,'wte':wte,'provenance':{'wte':p}}


def replay_document(value):
    doc=parse_document(value);is_ad=doc['base']['kind']=='ad';upstream=(ad if is_ad else mrf).replay_document(doc['base']['document']);scopes={'base':upstream['status'],'wte':'BLOCKED'}
    if upstream['status']!='READY':return {'status':upstream['status'],'issues':upstream['issues'],'scopes':scopes,'result':None}
    mrf_doc=doc['base']['document']['mrf'] if is_ad else doc['base']['document'];base=upstream['result']['mrf'] if is_ad else upstream['result'];ad_result=upstream['result']['ad'] if is_ad else None
    def blocked(status,code,path):return {'status':status,'issues':[*upstream['issues'],{'section':'wte','code':code,'path':path}],'scopes':{**scopes,'wte':status},'result':None}
    wte=doc['wte'];link=None
    if wte is None:return blocked('MISSING_INPUT','MISSING_INPUT','wte')
    try:
        if wte['kind']=='manual':result=calculate_waste_to_energy(wte['input'])
        else:
            process=base['process'];terminal=next((s for s in process['terminalStreams'] if s['key']==wte['streamKey']),None)
            if terminal is None:return blocked('INVALID','SOURCE_UNAVAILABLE','wte.streamKey')
            if 'feeds' in wte['settings'] or len(wte['declarations'])!=len(terminal['components']):return blocked('INVALID','CALCULATION','wte.declarations')
            same_ad=ad_result['link'] if ad_result and ad_result['link'] and ad_result['link']['streamKey']==terminal['key'] else None
            rows=[]
            for i,c in enumerate(terminal['components']):
                d=shared.exact(wte['declarations'][i],('id','dry','fossilCarbonFraction','heatingValue','source','routeFraction'),'WtE declaration')
                f=d['routeFraction'];valid_fraction=lambda x:type(x) in (int,float) and math.isfinite(x) and 0<=x<=1
                if d['id']!=c['id'] or not valid_fraction(f):return blocked('INVALID','CALCULATION','wte.declarations')
                ad_fraction=same_ad['allocations'][i]['routeFraction'] if same_ad else 0
                if same_ad and same_ad['allocations'][i]['id']!=c['id']:raise shared.ArchiveError('AD component order mismatch')
                if c['wetMass']>0 and f+ad_fraction>1:return blocked('INVALID','ROUTING_CONFLICT','wte.declarations')
                dry=shared.exact(d['dry'],('C','H','O','N','S','Cl','ash'),'Dry declaration')
                if not all(valid_fraction(v) for v in dry.values()):return blocked('INVALID','CALCULATION','wte.declarations')
                if c['dryMass']>0:
                    close=lambda x,y:abs(x-y)<=1e-10
                    mass=c['dryMass'];e=c['elementMasses']
                    if any(not close(dry[k],e[k]/mass) for k in ('C','H','O','N','S')) or not close(dry['Cl']+dry['ash'],(e['P']+c['uncharacterizedDryMass'])/mass) or dry['ash']<e['P']/mass-1e-10:return blocked('INVALID','COMPOSITION_CONFLICT','wte.declarations')
                available=c['wetMass']*1000/process['periodDays'];feed={'id':c['id'],'wetKgPerDay':available*f,'moistureFraction':0 if c['wetMass']==0 else min(1,c['waterMass']/c['wetMass']),'dry':dry,'fossilCarbonFraction':d['fossilCarbonFraction'],'heatingValue':d['heatingValue'],'source':d['source']}
                rows.append((feed,f,ad_fraction,available))
            land=mrf_doc['mrf']['landfill'];revenue=base['revenue']
            if any(row[0]['wetKgPerDay']>0 for row in rows) and ((land is not None and any(r['key']==terminal['key'] and r['destination']=='landfill' for r in land['routes'])) or (terminal['kind']=='product' and revenue is not None and any(p['productId']==terminal['id'] and p['marketedWetMass']>0 for p in revenue['products']))):return blocked('INVALID','ROUTING_CONFLICT','wte.streamKey')
            input_value={**wte['settings'],'feeds':[row[0] for row in rows]};result=calculate_waste_to_energy(input_value);allocations=[]
            for i,(feed,f,ad_fraction,available) in enumerate(rows):
                a=available*ad_fraction;reserved=feed['wetKgPerDay'];processed=result['feeds'][i]['processedWetKgPerDay'];unprocessed=result['feeds'][i]['unprocessedWetKgPerDay'];unassigned=max(0,available-a-reserved);error=available-a-processed-unprocessed-unassigned
                shared.require(abs(error)<=1e-8*max(1,available),'Routing closure')
                allocations.append({'id':feed['id'],'availableWetKgPerDay':available,'adRouteFraction':ad_fraction,'adReservedWetKgPerDay':a,'wteRouteFraction':f,'wteReservedWetKgPerDay':reserved,'wteProcessedWetKgPerDay':processed,'wteUnprocessedWetKgPerDay':unprocessed,'unassignedWetKgPerDay':unassigned,'balanceErrorKgPerDay':error})
            link={'streamKey':terminal['key'],'periodDays':process['periodDays'],'allocations':allocations,'input':input_value}
    except (ValueError,TypeError,KeyError,IndexError,OverflowError,ZeroDivisionError):return blocked('INVALID','CALCULATION','wte')
    warnings=list(dict.fromkeys([*upstream['result']['warnings'],'WTE_CONCEPTUAL_COMPLETE_OXIDATION_ONLY','NO_ANNUALIZATION_OR_CITY_DIVERSION_CREDIT','NO_COMBINED_PLANT_ENERGY_OR_FINANCIAL_TOTAL','NO_RESIDUE_DESTINATION_OR_COMPLIANCE_CLAIM',*(['EXPLICIT_CHLORINE_AND_INERT_ASH_PARTITION','PHOSPHORUS_COUNTED_AS_INERT_IN_THIS_SCREENING','UNPROCESSED_WTE_RESERVATION_NOT_AVAILABLE_FOR_DOUBLE_ROUTING'] if link else ['WTE_MANUAL_FEED_NOT_CONNECTED_TO_CITY_MASS'])]))
    return {'status':'READY','issues':upstream['issues'],'scopes':{**scopes,'wte':'READY'},'result':{'mrf':base,'ad':ad_result,'wte':{'source':wte['kind'],'result':result,'link':link},'warnings':warnings}}


def pack_project(value):
    document=parse_document(value);project=shared.json_bytes(document);results=shared.json_bytes(replay_document(document))
    manifest={'format':'openenviro-project-archive','version':9,'scope':SCOPE,'encoding':'UTF-8','compression':'STORE','resultPolicy':{'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'entries':[{'name':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()} for name,data in (('project.json',project),('results.json',results))]}
    return shared.encode_zip({'manifest.json':shared.json_bytes(manifest),'project.json':project,'results.json':results})


def inspect_archive(data):
    parts=shared.decode_zip(data);manifest=shared.read_json(parts['manifest.json'])
    shared.exact(manifest,('format','version','scope','encoding','compression','resultPolicy','entries'),'manifest')
    shared.require(manifest['format']=='openenviro-project-archive' and type(manifest['version']) in (int,float) and manifest['version']==9 and manifest['scope']==SCOPE and manifest['encoding']=='UTF-8' and manifest['compression']=='STORE' and manifest['resultPolicy']=={'absoluteTolerance':1e-7,'relativeTolerance':1e-10},'Unsupported WtE archive')
    shared.require(type(manifest['entries']) is list and len(manifest['entries'])==2,'Invalid entry list')
    for entry,name in zip(manifest['entries'],('project.json','results.json')):
        shared.exact(entry,('name','bytes','sha256'),'entry');shared.require(entry['name']==name and type(entry['bytes']) in (int,float) and entry['bytes']==len(parts[name]) and entry['sha256']==hashlib.sha256(parts[name]).hexdigest(),'WtE SHA-256/size mismatch')
    document=parse_document(shared.read_json(parts['project.json']));replay=replay_document(document)
    shared.require(shared.results_agree(replay,shared.read_json(parts['results.json'])),'Stored WtE results do not reproduce')
    return {'document':document,'replay':replay,'integrity':'CHECKED','resultStatus':'REPRODUCED'}


def inspect_connected_archive(data):
    manifest=shared.read_json(shared.decode_zip(data)['manifest.json']);shared.exact(manifest,('format','version','scope','encoding','compression','resultPolicy','entries'),'manifest')
    if type(manifest['version']) in (int,float) and manifest['version']==9:return {'kind':'wte',**inspect_archive(data)}
    return ad.inspect_connected_archive(data)


def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('command',choices=('inspect','replay','pack','attach','validate'));parser.add_argument('input',type=Path);parser.add_argument('--settings',type=Path);parser.add_argument('--out',type=Path);parser.add_argument('--allow-draft',action='store_true');a=parser.parse_args(argv)
    try:
        shared.require((a.command=='attach')==(a.settings is not None),'Attach requires exactly one settings file')
        packing=a.command in ('pack','attach');shared.require(packing or not a.allow_draft,'Draft flag is only for pack/attach')
        if packing:
            shared.require(a.out is not None and a.out.suffix=='.openenviro','Pack/attach requires explicit new .openenviro output')
            if a.command=='attach':
                base=ad.inspect_connected_archive(shared.bounded_file(a.input,shared.MAX_BYTES));shared.require(base['kind'] in ('mrf','ad'),'V7 or V8 attachment only')
                settings=shared.exact(shared.read_json(shared.bounded_file(a.settings,shared.MAX_PART)),('wte','provenance'),'WtE attachment')
                document=parse_document({'kind':'openenviro-wte-project','schemaVersion':1,'model':MODEL,'base':{'kind':base['kind'],'document':base['document']},**settings})
            else:document=parse_document(shared.read_json(shared.bounded_file(a.input,shared.MAX_PART)))
            replay=replay_document(document);shared.require(replay['status']=='READY' or (a.allow_draft and replay['status']=='MISSING_INPUT'),'Project is not ready; invalid projects cannot be exported by CLI');data=pack_project(document)
        elif a.command=='validate':
            replay=replay_document(shared.read_json(shared.bounded_file(a.input,shared.MAX_PART)));data=shared.json_bytes({k:replay[k] for k in ('status','scopes','issues')})
        else:
            item=inspect_connected_archive(shared.bounded_file(a.input,shared.MAX_BYTES));data=shared.json_bytes(item if a.command=='inspect' else item['replay'])
        if a.out is not None:
            with a.out.open('xb') as f:f.write(data)
            print(json.dumps({'status':'WRITTEN','bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}))
        else:sys.stdout.buffer.write(data)
        return 0
    except (ValueError,OSError,TypeError,OverflowError,KeyError) as exc:print(json.dumps({'status':'ERROR','error':str(exc)[:1000]},ensure_ascii=True),file=sys.stderr);return 2

if __name__=='__main__':sys.exit(main())
