"""Material routing -> residual components -> annual methane cohorts and footprint bucket."""
from math import fsum
from dataclasses import asdict
import re
from bounds import need,near,num,integer,fields,node,sha
from openenviro.mrf import calculate_mrf
from openenviro.landfill import LandfillCapacityInput,calculate_landfill_capacity
from openenviro.landfill_gas import LandfillGasWasteYear,project_landfill_gas
from openenviro.methane import (MethaneManagementAssumptions,EnergyRecoveryAssumptions,
                                calculate_integrated_energy_recovery)
from openenviro.leachate import calculate_water_balance,calculate_leachate_loads
from openenviro.fleet import TransferInput,calculate_transfer

ELEMENTS='CHONSP'


def validate_site(s):
    fields(s,'schema kind source target materials gas water land fleet')
    need(s['schema']=='oe-residue-study/1' and s['kind']=='synthetic' and
         isinstance(s['source'],str) and s['source'].strip(),'scenario provenance')
    materials=s['materials']
    need(0<len(materials)<=12 and len({m['id'] for m in materials})==len(materials),'components')
    near(fsum(num(m['share'],1e-8,1) for m in materials),1,'composition',0,1e-12)
    for p in materials:
        fields(p,'id share moisture bioDry L0 elements')
        need(re.fullmatch('[A-Za-z][A-Za-z0-9_]{0,20}',p['id']),'material id')
        need(len(p['elements'])==6 and fsum(num(x,0,1) for x in p['elements'])<=1,'dry elements')
        num(p['moisture'],0,1)
        num(p['bioDry'],0,1)
        num(p['L0'],0,1000)
    need(s['target'] in {p['id'] for p in materials},'target')
    g=s['gas']
    fields(g,'k methaneFraction densityKgM3 afterYears management energy')
    integer(g['afterYears'],1,100)
    num(g['k'],0,5)
    num(g['methaneFraction'],.001,1)
    num(g['densityKgM3'],.01,2)
    for part,cls in [('management',MethaneManagementAssumptions),('energy',EnergyRecoveryAssumptions)]:
        need(set(g[part])==set(cls.__dataclass_fields__),'explicit '+part)
        for k,v in g[part].items():
            if k in ('installed_capacity_kw','electricity_price_per_mwh','useful_heat_price_per_mwh',
                     'variable_cost_per_gross_mwh','fixed_annual_cost'):
                need(v is None,'linear unlimited recovery and separate prices required')
            else:num(v,0,100)
    need(g['energy']['methane_destruction_fraction']==g['management']['energy_destruction_fraction'],'destruction')
    for m in materials:
        # Necessary C bound. CH4-C only, never presented as a full biochemical balance.
        need(m['L0']*g['densityKgM3']*.75<=1000*(1-m['moisture'])*m['elements'][0]+1e-10,'methane exceeds carbon')
        need(m['L0']==0 or m['bioDry']>0,'nondegradable yield')
    fields(s['water'],'depthM rainMm etMm runoff collection drainage storageMm chlorideMgL')
    fields(s['land'],'density cover availableM3')
    for v in s['water'].values():num(v)
    for k in ('runoff','collection','drainage'):num(s['water'][k],0,1)
    num(s['water']['depthM'],.1,500)
    num(s['land']['density'],.01,10)
    num(s['land']['cover'],0,3)
    num(s['land']['availableM3'],0)
    fields(s['fleet'],'nominal_payload utilization loading_minutes unloading_minutes site_minutes haul_a haul_b shift_hours off_route_fraction depot_minutes')
    for v in s['fleet'].values():num(v)
    recovery(g,1)
    return next(x for x in materials if x['id']==s['target'])


def recovery(g,q):
    obj=calculate_integrated_energy_recovery(q,MethaneManagementAssumptions(**g['management']),
        EnergyRecoveryAssumptions(**g['energy']),g['densityKgM3'])
    gas=obj['adjusted_management']['volumes']
    e=obj['energy']
    near(q,fsum(gas[k] for k in ('oxidized_methane','destroyed_methane','emitted_methane')),'CH4')
    near(e['fuel_energy_mwh'],fsum(e[k] for k in ('net_electricity_mwh','parasitic_electricity_mwh',
         'useful_heat_mwh','unutilized_heat_mwh','unconverted_fuel_energy_mwh')),'CHP energy')
    return dict(generatedM3=q,emittedKg=gas['emitted_methane']*g['densityKgM3'],
                netKWh=1000*e['net_electricity_mwh'],managementM3=gas,CHP=e)


def water_model(w,occupied,start):
    # No inferred conversion of a tonne of new waste to a volume of water.
    # The year-end equivalent horizontal footprint is exposed for that model year.
    periods=[]
    for i,v in enumerate(occupied):
        area=v/w['depthM']
        surface=dict(id='cell',state='active',area_m2=area,precipitation_mm=w['rainMm'],
            runoff_fraction=w['runoff'],evapotranspiration_demand_mm=w['etMm'],external_water_m3=0,
            storage_capacity_m3=area*w['storageMm']/1000,drainage_fraction=w['drainage'],
            collection_fraction=w['collection'])
        periods.append(dict(year=start+i,month=None,surfaces=[surface]))
    raw=dict(time_step='annual',surfaces=[dict(id='cell',initial_storage_m3=0)],periods=periods)
    result=calculate_water_balance(raw)
    load=calculate_leachate_loads(dict(time_step='annual',periods=[dict(year=r['year'],month=None,
        volume_m3=r['collected_m3'],pollutants=[dict(id='chloride',concentration_mg_l=w['chlorideMgL'])])
        for r in result['rows']]))
    for row in result['rows']:
        near(row['balance_error_m3'],0,'water closure')
    near(load['totals']['pollutants'][0]['load_kg'],result['totals']['collected_m3']*w['chlorideMgL']/1000,'kg Cl')
    return raw,result,load


def component(m,wet):
    dry=wet*(1-m['moisture'])
    bio=dry*m['bioDry']
    return dict(id=m['id'],wet_mass=wet,dry_mass=dry,water_mass=wet-dry,
                biodegradable_dry_mass=bio,remaining_dry_mass=dry-bio,
                element_masses={k:dry*x for k,x in zip(ELEMENTS,m['elements'])},
                uncharacterized_dry_mass=dry*(1-fsum(m['elements'])))


def route(s,option,daily,days):
    """One process gate. Split each dry component with its water. No reaction."""
    q=daily*days
    materials=s['materials']
    feed=[component(m,q*m['share']) for m in materials]
    need(daily<=option['capacity']+1e-7 and option['other']==0,'capacity or unknown exit')
    if option['process']=='direct':
        need(option['product']==0,'direct recovery')
        return None,feed,0.
    need(option['process']=='mechanical','unmodelled reaction')
    a=[dict(component_id=m['id'],fraction=option['product']/m['share'] if m['id']==s['target'] else 0)
       for m in materials]
    zero=[dict(component_id=m['id'],fraction=0) for m in materials]
    # Rated effective daily throughput, expressed as a 24 h equivalent, not a staffing schedule.
    raw=dict(period_days=days,components=feed,stages=[dict(id=option['id'],
        capacity_tonnes_per_hour=option['capacity']/24,operating_hours=24*days,availability_fraction=1,
        products=[dict(id='bale',target_component_ids=[s['target']],allocations=a)],
        other_outflow=dict(id='unused',allocations=zero))])
    result=calculate_mrf(raw)
    totals=result['totals']
    near(totals['products']['wet_mass'],q*option['product'],'fibre output',1e-5)
    near(totals['capacity_bypass']['wet_mass'],0,'bypass',1e-5)
    residual=[x['components'] for x in result['terminal_streams'] if x['kind'] in ('capacity-bypass','final-reject')]
    return raw,[row for group in residual for row in group],totals['products']['wet_mass']


def camel(o):
    if isinstance(o,list):return [camel(q) for q in o]
    if isinstance(o,dict):return {re.sub('_([a-z])',lambda a:a[1].upper(),k):camel(v) for k,v in o.items()}
    return o


def chain(s,n,gis,years,flows,run_id):
    """Replay a selected economic solution using original SDK models, then issue TS claims."""
    validate_site(s)
    days=n['days']
    start=years[0]['year']
    need(len(years)==len(flows)==n['years'] and len(set(f['id'] for f in n['options']))==len(n['options']),'plan size')
    ms=s['materials']
    l=s['land']
    schedules={m['id']:[] for m in ms}
    stored=[]; records=[]; jobs=[]
    for t,(yr,matrix) in enumerate(zip(years,flows)):
        year=start+t
        need(yr['year']==year and len(matrix)==len(n['loads']),'nonconsecutive years')
        legs=[]
        for src,row in zip(n['loads'],matrix):
            need(len(row)==len(n['options']),'dimension')
            for f,qty in zip(n['options'],row):
                num(qty)
                if qty>0:
                    v=calculate_transfer(TransferInput(daily_waste=qty,haul_one_way_km=src['km'][f['id']],**s['fleet']))
                    need(v.feasible,'unserviceable shift')
                    legs.append(dict(source=src['id'],to=f['id'],tonnesDay=qty,**asdict(v)))
        intake=[]; outputs=[]; rejects=[]; disposal=[]
        for j,f in enumerate(n['options']):
            mass=fsum(row[j] for row in matrix)
            if not mass:continue
            raw,rows,product=route(s,f,mass,days)
            reject=fsum(r['wet_mass'] for r in rows)
            near(mass*days,product+reject,'terminal ownership')
            intake.append(dict(to=f['id'],quantity=mass))
            outputs.append(dict(mrf=camel(raw),product=product,reject=reject))
            rejects.extend(rows)
            km=gis['disposal'][f['site']]
            if km>0 and reject>0:
                transfer=calculate_transfer(TransferInput(daily_waste=reject/days,haul_one_way_km=km,**s['fleet']))
                need(transfer.feasible,'residue transfer')
                disposal.append(dict(source=f['id'],tonnesDay=reject/days,**asdict(transfer)))
        near(fsum(i['quantity'] for i in intake),yr['daily'],'allocated generated mass')
        for key,h in schedules.items():
            h.append(fsum(x['wet_mass'] for x in rejects if x['id']==key))
        wet=fsum(h[-1] for h in schedules.values())
        dry=fsum(x['dry_mass'] for x in rejects)
        water=fsum(x['water_mass'] for x in rejects)
        chars={k:fsum(x['element_masses'][k] for x in rejects) for k in ELEMENTS}
        unknown=fsum(x['uncharacterized_dry_mass'] for x in rejects)
        near(wet,dry+water,'residue moisture')
        near(dry,fsum(chars.values())+unknown,'dry chemistry')
        vol=calculate_landfill_capacity(LandfillCapacityInput(wet,l['density'],l['cover']))
        stored.append(vol['occupied_volume'])
        records.append(dict(year=year,inbound=legs,residueTransfers=disposal,wetT=wet,dryT=dry,waterT=water,
            elementsT=chars,uncharacterizedT=unknown,bioDryT=fsum(r['biodegradable_dry_mass'] for r in rejects),
            productT=fsum(o['product'] for o in outputs),occupiedM3=fsum(stored)))
        jobs.append(dict(year=year,daily=yr['daily'],intake=intake,outputs=outputs,days=days))
    need(fsum(stored)<=l['availableM3']+1e-6,'landfill space')
    g=s['gas']
    end=years[-1]['year']+g['afterYears']
    gas=cohorts(schedules,start,end,g,{m['id']:m['L0'] for m in ms})
    w,water,load=water_model(s['water'],[r['occupiedM3'] for r in records],start)
    ts=node('material.mjs',dict(mode='verify',source=run_id,water=camel(w),rows=jobs,
        parts=[dict(name=m['id'],fraction=m['share'],moistureFraction=m['moisture']) for m in ms]))
    for t,r in enumerate(records):
        row=ts['rows'][t]
        near(r['wetT'],row['landfill'],'residual')
        near(r['productT'],row['product'],'exports')
        near(row['dry']+row['water'],years[t]['daily']*days,'TS wet mass')
        for label in ('collected','leakage'):
            near(ts[label][t],water['rows'][t][label+'_m3'],'E01 parity')
        r.update(dryFeedT=row['dry'],waterFeedT=row['water'],edgesTonnesDay=row['edges'])
    return dict(schema='oe-residual-ledger/1',basis=run_id,source=s['source'],siteSha256=sha(s),
                units='t wet per model year unless marked, m3 CH4/y, kg Cl/y',gas=gas,
                annual=records,residueTonnes=schedules,hydrology=water,collectedLoads=load,
                boundary='exports at gate, stored residues before decay, water from rainfall only',
                incomplete=['field calibration','post-closure water','chemical fate','ultimate emissions'])


def cohorts(schedules,start,end,g,yields):
    need(set(yields)==set(schedules) and len({len(x) for x in schedules.values()})==1,'missing gas source')
    runs=[];cases=[]
    for key,masses in schedules.items():
        p=num(yields[key],0,1000,'potential')
        waste=[LandfillGasWasteYear(i,num(q)) for i,q in enumerate(masses,start)]
        runs.append(project_landfill_gas(waste,g['k'],p,g['methaneFraction'],end, legacy_R10=True)['rows'])
        cases.append(dict(start=start,end=end,k=g['k'],L0=p,masses=masses))
    typescript=node('compare.mjs',cases)
    results=[]
    for i,y in enumerate(range(start,end+1)):
        for j,r in enumerate(runs):
            near(r[i]['methane_volume'],typescript[j][i],'gas parity')
        results.append(dict(year=y,**recovery(g,fsum(r[i]['methane_volume'] for r in runs))))
    return results


def owned_example(s,declarations=None):
    """Recompute the original V2 material+AD+compost+thermal example before inspecting any exits."""
    validate_site(s)
    v=node('material.mjs',dict(mode='existing'))
    r=v['routing']; b=v['basis']; store=r['annualStorage']
    need(store and store['designYear']==b['designYear'] and b['unit']=='t/day','annual basis')
    n=store['representedDays']
    q={x['id']:x['stored']['wetTonnesPerDay']*n for x in r['residue'] if x['stored']['wetTonnesPerDay']>0}
    q['direct']=store['annualStoredTonnes']-fsum(q.values())
    need(q['direct']>=0,'storage')
    t=store['designYear']
    _,water,load=water_model(s['water'],[store['occupiedVolume']],t)
    out=dict(view=v['viewDigest'],year=t,tonnes=q,unassignedTonnesDay=r['unallocated']['wetTonnesPerDay'],
        targetMarginM3=store['targetMargin'],eligibility='BLOCKED' if store['targetMargin']<0 or
        r['unallocated']['wetTonnesPerDay'] else 'REVIEW',annualBucket=water['totals'],collected=load['totals'],
        methane='MISSING_INPUT',source=s['source'],scope='single accepted year, no extrapolation of intake')
    if declarations is not None:
        fields(declarations,'view source kind potential')
        need(declarations['view']==v['viewDigest'] and declarations['source'] and
             declarations['kind']=='synthetic','wrong view')
        out.update(methane='CONDITIONAL',declarations=declarations,
                   annualGas=cohorts({k:[v] for k,v in q.items()},t,t+s['gas']['afterYears'],
                                     s['gas'],declarations['potential']))
    return out
