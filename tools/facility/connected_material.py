#!/usr/bin/env python3
"""Independent Python composition of accepted V5 and MRF engines; read-only design day."""
import argparse
import json
from pathlib import Path
import sys
import re
from material_routing import preview_routing, read_plan, digest, shared, zero, add, equal_vector, need
from mrf_archive import calculate, calculate_mrf, MODEL

SCHEMA = 'openenviro-connected-material-plan-v1'
SCOPE = 'PROJECT_BOUND_CONNECTED_MATERIAL_PREVIEW'
TERMINALS = ('DISPOSAL', 'OTHER_BOUNDARY', 'UNRESOLVED')

def rows(v, low, high, label):
    need(type(v) is list and low <= len(v) <= high, 'Invalid row count: '+label)
    return v

def identifier(v):
    need(type(v) is str and re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]{0,63}', v), 'Invalid identifier')
    return v

def sum_vectors(vectors):
    result = zero()
    for v in vectors:
        add(result, v)
    return result

def allocations(v):
    for a in rows(v,1,30,'allocations'):
        shared.exact(a,('componentId','fraction'),'allocation'); identifier(a['componentId'])

def validate_stage(s):
    shared.exact(s,('id','capacityTonnesPerHour','operatingHours','availabilityFraction','products','otherOutflow'),'stage'); identifier(s['id'])
    for p in rows(s['products'],1,8,'products'):
        shared.exact(p,('id','targetComponentIds','allocations'),'product'); identifier(p['id'])
        for c in rows(p['targetComponentIds'],1,30,'targets'): identifier(c)
        allocations(p['allocations'])
    other=shared.exact(s['otherOutflow'],('id','allocations'),'other outflow');identifier(other['id']);allocations(other['allocations'])

def basis(r):
    return dict(archiveSha256=r['basis']['archiveSha256'], routingPlanSha256=r['planSha256'], mrfProjectFingerprint=MODEL['fingerprint'], periodDays=1, unit='t/day')

def component_map(r):
    return [dict(id='c'+str(c['componentIndex']), componentIndex=c['componentIndex'], componentName=c['componentName']) for c in r['source']['components']]

def inspect_connected(archive, routing_plan):
    r = preview_routing(archive, routing_plan)
    b = basis(r)
    return dict(status='PLAN_REQUIRED', scope=SCOPE, basis=b, projectBasis=r['basis'], components=component_map(r), inlets=[d for d in r['destinations'] if d['disposition']=='FACILITY_INLET'], planTemplate=dict(schema=SCHEMA, basis=b, entryRoutes=[], facilities=[]))

def preview_connected(archive, routing_plan, plan_bytes):
    r = preview_routing(archive, routing_plan)
    b = basis(r)
    p = shared.exact(read_plan(plan_bytes), ('schema','basis','entryRoutes','facilities'), 'connected plan')
    need(p['schema']==SCHEMA, 'Unsupported connected plan')
    shared.exact(p['basis'], b.keys(), 'basis')
    for k, expected in b.items():
        actual = p['basis'][k]
        need((type(actual) in (int,float) if type(expected) is int else type(actual) is type(expected)) and actual==expected, 'Stale or mismatched connected plan basis')
    cmap = component_map(r)
    def empty():
        return [dict(id=c['id'], **zero()) for c in cmap]
    facilities = rows(p['facilities'],1,4,'facilities')
    indexes, incoming, counts = {}, {}, {}
    stage_count=0
    for i,f in enumerate(facilities):
        shared.exact(f,('id','provenance','stages','outputs'),'facility')
        name=identifier(f['id']); need(name not in indexes,'Duplicate facility ID')
        indexes[name]=i; incoming[name]=empty(); counts[name]=0
        src=shared.exact(f['provenance'],('kind','citation'),'provenance')
        citation=src['citation']
        need(src['kind'] in ('SYNTHETIC','ASSUMPTION','MEASURED','PUBLISHED') and type(citation) is str and citation.strip() and len(citation)<=512 and not re.search(r'[\x00-\x1f\x7f]',citation),'Explicit facility provenance required')
        stage_count+=len(rows(f['stages'],1,8,'stages')); rows(f['outputs'],1,81,'outputs')
        for stage in f['stages']: validate_stage(stage)
    need(stage_count<=8,'At most eight stages across connected facilities')
    inlet_ids=[d['id'] for d in r['destinations'] if d['disposition']=='FACILITY_INLET']; entries={}
    for e in rows(p['entryRoutes'],1,16,'entry routes'):
        shared.exact(e,('destinationId','facilityId'),'entry route'); dest=identifier(e['destinationId']); facility=identifier(e['facilityId'])
        need(dest in inlet_ids and facility in indexes and dest not in entries,'Unknown or duplicate inlet ownership'); entries[dest]=facility
    need(len(entries)==len(inlet_ids),'Each facility inlet must have one explicit owner')
    links=[]; terminal=empty(); boundaries={k:zero() for k in TERMINALS}
    def route(origin,target,components,from_index):
        shared.exact(target,('kind','id'),'target'); name=identifier(target['id']); total=sum_vectors(components)
        if target['kind']=='FACILITY':
            need(name in indexes and indexes[name]>from_index,'Unknown, cyclic or backward facility route'); dest=incoming[name]; counts[name]+=1
        else:
            need(target['kind'] in TERMINALS,'Unknown terminal classification'); dest=terminal; add(boundaries[target['kind']],total)
        need(len(dest)==len(components),'Component inventory changed')
        for a,c in zip(dest,components):
            need(a['id']==c['id'],'Component order changed'); add(a,c)
        links.append(dict(origin=origin,target=target,components=components,vector=total))
    for d in r['destinations']:
        parts=empty()
        for row in r['routes']:
            if row['destinationId']==d['id']: add(parts[row['componentIndex']],row['vector'])
        equal_vector(sum_vectors(parts),d['vector'])
        route(dict(kind='PROJECT_ROUTING',destinationId=d['id']),dict(kind='FACILITY',id=entries[d['id']]) if d['disposition']=='FACILITY_INLET' else dict(kind=d['disposition'],id=d['id']),parts,-1)
    results=[]
    for i,f in enumerate(facilities):
        name=f['id']; need(counts[name]>0,'Facility must have explicit upstream ownership')
        result=calculate(calculate_mrf,dict(periodDays=1,components=incoming[name],stages=f['stages']))
        output_map={}
        for o in f['outputs']:
            shared.exact(o,('streamKey','target'),'output route'); key=o['streamKey']; need(type(key) is str and key not in output_map,'Duplicate or invalid output stream key'); output_map[key]=o['target']
        need(len(output_map)==len(result['terminalStreams']),'Every facility output, including zero, must be routed exactly once')
        for stream in result['terminalStreams']:
            need(stream['key'] in output_map,'Missing or unknown facility output'); equal_vector(sum_vectors(stream['components']),stream['totals'])
            route(dict(kind='FACILITY_OUTPUT',facilityId=name,streamKey=stream['key']),output_map[stream['key']],stream['components'],i)
        totals=result['totals']; equal_vector(totals['input'],totals['output'])
        results.append(dict(id=name,provenance=f['provenance'],feed=totals['input'],output=totals['output'],stages=[dict(id=s['id'],capacityWetMass=s['capacityWetMass'],processedWetMass=s['processedTotals']['wetMass'],bypassWetMass=s['capacityBypass']['totals']['wetMass'],unusedCapacityWetMass=s['unusedCapacityWetMass']) for s in result['stages']],productWetMass=totals['products']['wetMass'],capacityBypassWetMass=totals['capacityBypass']['wetMass']))
    for c,t in zip(r['source']['components'],terminal): equal_vector(c['vector'],t)
    total=sum_vectors(terminal); equal_vector(total,r['source']['vector']);equal_vector(total,sum_vectors(boundaries.values()))
    return dict(status='PREVIEW',scope=SCOPE,schema='openenviro-connected-material-report-v1',basis=b,projectBasis=r['basis'],connectedPlanSha256=digest(plan_bytes),components=cmap,source=dict(vector=r['source']['vector'],outsideSelectionWetMass=r['source']['outsideSelectionWetMass'],provenance=r['source']['provenance']),facilities=results,links=links,closure=dict(status='BALANCED_WITHIN_TOLERANCE',terminalComponents=terminal,terminal=total,byDisposition=boundaries),application='NOT_APPLIED',authenticity='NOT_ESTABLISHED',limitations=['ONE_SELECTED_MUNICIPAL_DESIGN_DAY_ONLY','EXPLICIT_ACYCLIC_MRF_SEPARATION_ONLY','NO_CHEMICAL_OR_ENERGY_TRANSFORMATION','NO_ANNUALIZATION_OR_AVOIDED_DISPOSAL_CLAIM','PRODUCT_IS_NOT_VERIFIED_RECOVERY','OUTSIDE_SELECTION_COMPOSITION_UNKNOWN'])

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('command',choices=('inspect','preview'));p.add_argument('archive',type=Path);p.add_argument('routing',type=Path);p.add_argument('plan',type=Path,nargs='?');p.add_argument('--out',type=Path);a=p.parse_args()
    try:
        need((a.command=='preview')==(a.plan is not None),'Preview requires exactly one connected plan')
        archive=shared.bounded_file(a.archive,shared.MAX_BYTES); routing=shared.bounded_file(a.routing,shared.MAX_PART)
        result=preview_connected(archive,routing,shared.bounded_file(a.plan,shared.MAX_PART)) if a.command=='preview' else inspect_connected(archive,routing)
        data=(json.dumps(result,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n').encode('utf-8');need(len(data)<=4*1024*1024,'Report size limit')
        if a.out is None: sys.stdout.buffer.write(data)
        else:
            with a.out.open('xb') as f:f.write(data)
    except (ValueError,OSError,OverflowError,TypeError,KeyError) as exc:
        print('CONNECTED MATERIAL STOP:',exc,file=sys.stderr);return 1
    return 0
if __name__=='__main__':raise SystemExit(main())
