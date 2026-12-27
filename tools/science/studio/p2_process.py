"""Annual scenario. All component fractions, machine responses and buyer rules are declarations."""
from itertools import permutations
from math import fsum, isclose
from bounds import need
from split_ad import run_ad, _settings, AD_ELEMENTS
from conversion_review import examples, engine, PRODUCTS, AGENT
from network_dispatch import _engines, CONSTANTS

ORDERS=[''.join(x) for x in permutations('SOM')]
MIXES=('dry','organic','residual','mixed')
ZERO=(0.,0.,0.,0.)
def scaled(v,x):
    return tuple(i*x for i in v)
def add(*vs):
    return tuple(map(fsum,zip(*vs))) if vs else ZERO
def close(x,y):
    need(isclose(x,y,rel_tol=1e-10,abs_tol=1e-8),'balance')

def trace(intake,mixtures):
    """Reverse allocation. Split outputs are declared. Upstream donors share the blend pro rata."""
    index={r['id']:r for r in intake['receivers']}
    routes=intake['routes']
    seen=set()
    for r in routes:
        k=(r['start'],r['port'],r['end'])
        need(k not in seen and r['grams']>0,'duplicate')
        seen.add(k)
    order=set(index)
    portions={k:mixtures[v['material']] for k,v in index.items()}
    todo={r['start'] for r in routes}
    while todo:
        progress=False
        for k in sorted(todo):
            dest=[r for r in routes if r['start']==k]
            if not all(r['end'] in order for r in dest): continue
            total=sum(r['grams'] for r in dest)
            portions[k]=add(*(scaled(portions[r['end']],r['grams']/total) for r in dest))
            order.add(k)
            todo.remove(k)
            progress=True
        need(progress,'cycle')
    rows=[dict(r,year=intake['year'],unit='t/y',vector=scaled(portions[r['end']],r['grams']/1e6)) for r in routes]
    for node in order:
        left=add(*(r['vector'] for r in rows if r['end']==node))
        right=add(*(r['vector'] for r in rows if r['start']==node))
        if node in index:close(sum(left),index[node]['grams']/1e6)
        elif sum(left)>0:
            for x,y in zip(left,right):close(x,y)
    fresh=add(*(r['vector'] for r in rows if r['end'] in index))
    close(sum(fresh),intake['grams']/1e6)
    return rows,fresh

def sort_line(feed,c,order,days):
    """S diverts fines to residue. O and M each issue a bale lot. Overload bypasses one machine."""
    rates={'S':(c['sieve']/100,.55,.3,.7),'O':(c['optical']/100,.045,.02,0.),
           'M':(c['manual']/100,.12,.05,0.)}
    ratio=c['return']/100
    eps=1e-9
    reverse=ZERO
    for step in range(1,501):
        v=add(feed,reverse)
        stages=[]
        lots=[]
        fines=ZERO
        for k in order:
            total=sum(v)
            capacity=c['cap'+k]*days
            processed=min(total,capacity)
            take=processed/total if total else 0
            removed=tuple(x*eff*take for x,eff in zip(v,rates[k]))
            stages.append(dict(machine=k,load=total,capacity=capacity,excess=total-processed,
                               processed=processed,separated=sum(removed),efficiency=sum(removed)/processed if processed else None))
            v=tuple(x-y for x,y in zip(v,removed))
            if k=='S':fines=removed
            elif sum(removed)>0:
                mass=sum(removed)
                purity=100*removed[0]/mass
                dirt=100-purity
                sold=purity>=c['purity'] and dirt<=c['dirt']
                lots.append(dict(id=k+'-01',vector=removed,tonnes=mass,purity=purity,dirt=dirt,
                                 sold=sold,revenue=mass*c['sale'] if sold else 0.,
                                 fate='buyer' if sold else 'cell'))
        tails=add(fines,v)
        evaporated=tails[2]*c['loss']/100
        tails=tuple(x-evaporated if j==2 else x for j,x in enumerate(tails))
        new=scaled(tails,ratio)
        gap=max(abs(a-b) for a,b in zip(new,reverse))
        if gap<=eps:break
        reverse=new
    else:raise ValueError('loop:return')
    need(ratio<1 or sum(feed)==0,'loop:return')
    purge=scaled(tails,1-ratio)
    clean=add(*(b['vector'] for b in lots if b['sold']))
    rejected=add(*(b['vector'] for b in lots if not b['sold']))
    landfill=add(purge,rejected)
    outputs=add(clean,landfill,(0.,0.,evaporated,0.))
    errors=[b-a for a,b in zip(feed,outputs)]
    need(max(map(abs,errors))<=2e-9,'balance')
    return dict(order=order,loads=stages,lots=lots,feed=feed,returned=reverse,purge=purge,accepted=clean,
                rejected=rejected,landfill=landfill,evaporated=evaporated,error=errors,iterations=step,
                gap=gap,tolerance=eps,gross=sum(feed)+sum(reverse),income=sum(b['revenue'] for b in lots))

def bio(rows,days,c):
    settings=dict(conversion=c['conversion'],capture=90,chp=80,water=.1,aux=25)
    s=_settings(settings)
    blends=[]
    for year,v in rows:
        row=dict(year=year,wet=fsum(v),water=v[2],dry=v[0]+v[1]+v[3],bio=v[1])
        row.update({k:v[1]*s[k] for k in AD_ELEMENTS})
        blends.append(row)
    return run_ad(blends,days,settings)['years']

def thermal(feeds,days,c):
    """Three mutually exclusive simulations for the same standardized wet teaching feed.
    Heat in declared downstream products is not assumed to be electric power.
    """
    src=dict(kind='SYNTHETIC',citation='OpenEnviro process example. Same Food assay for three alternatives.')
    dry=dict(C=.45,H=.06,O=.35,N=.025,S=.002,Cl=.003,ash=.11)
    tonnes=[min(x,c['hotCap']*days) for x in feeds]
    ops=[]
    fixed=CONSTANTS.copy()
    aux=fixed.pop('auxElectricKwhPerT')
    for t in tonnes:
        flow=t*1000/days
        feed=dict(id='Residual',wetKgPerDay=flow,moistureFraction=.6,dry=dry,fossilCarbonFraction=0,
                  heatingValue=dict(basis='DRY_LHV',mjPerKg=20),source=src)
        ops.append(dict(feeds=[feed],auxiliaryFuel=None,capacityKgPerHour=c['hotCap']*1000/24,
                        scheduledHoursPerDay=24,availabilityFraction=1,auxElectricKwhPerDay=flow*aux/1000,
                        calciumHydroxideKgPerDay=flow*.003,source=src,minimumWasteLhvMjPerKg=6,**fixed))
    out=[]
    for mass,t,w in zip(feeds,tonnes,_engines(ops),strict=True):
        a,b,e=w['combustion'],w['cleaning'],w['energy']
        factor=days/1000
        streams={name:b[key+'KgPerDay']*factor for name,key in
                 [('bottom','bottomAsh'),('apc','dryCleaningResidue'),('stack','stackGas'),('dust','stackDust')]}
        extra=a['dryAirKgPerDay']*factor+.003*t
        close(t+extra,fsum(streams.values()))
        close(t,w['throughput']['processedWetKgPerDay']*factor)
        rows=[dict(process='wte',added=extra,chemical=0.,net=e['netElectricKwhPerDay']*days,
                   heat=e['usefulHeatKwhPerDay']*days,aux=e['auxElectricKwhPerDay']*days,
                   inputEnergy=e['wasteKwhPerDay']*days,heatIn=0.,streams=streams)]
        for tech,s in examples().items():
            products={}
            for name in PRODUCTS[tech]:
                gas=name=='rawGas'
                products[name]={('speciesKgPerKgWetFeed' if gas else 'elementsKgPerKgWetFeed'):
                    {k:s[name+'_'+k] for k in (engine.SPECIES if gas else engine.ELEMENTS)},
                    'chemicalEnergyMjPerKgWetFeed':s[name+'_energy']}
            op=dict(capacityWetKgPerHour=c['hotCap']*1000/24,scheduledHoursPerDay=24,availabilityFraction=1,
                    deliveredHeatMjPerKgWetFeed=s['deliveredHeatMjPerKgWetFeed'],
                    auxElectricKwhPerKgWetFeed=s['auxElectricKwhPerKgWetFeed'],source=src)
            args=dict(feed=dict(requestedWetKgPerDay=t*1000/days,moistureFraction=.6,dry=dry,dryLhvMjPerKg=20,source=src),
                      operation=op,products=products,yieldSource=src)
            if tech=='gasification':args['agent']={**{k:s[k] for k in AGENT},'source':src}
            model=engine.calculate_pyrolysis if tech=='pyrolysis' else engine.calculate_gasification
            r=model(args)
            energy=r['energy']
            streams={k:item['massKgPerDay']*factor for k,item in r['products'].items()}
            extra=r['throughput']['agentKgPerDay']*factor
            close(t,r['throughput']['processedWetKgPerDay']*factor)
            close(t+extra,fsum(streams.values()))
            close(energy['feedChemicalKwhPerDay']+energy['deliveredHeatKwhPerDay'],
                  energy['productChemicalKwhPerDay']+energy['unallocatedLhvLedgerKwhPerDay'])
            aux=energy['importedElectricKwhPerDay']*days
            rows.append(dict(process=tech,added=extra,chemical=energy['productChemicalKwhPerDay']*days,
                             net=-aux,heat=None,aux=aux,inputEnergy=energy['feedChemicalKwhPerDay']*days,
                             heatIn=energy['deliveredHeatKwhPerDay']*days,streams=streams))
        out.append(dict(available=mass,tonnes=t,days=days,bypass=mass-t,moisture=60,models=rows))
    return out
