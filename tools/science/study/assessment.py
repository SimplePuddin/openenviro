"""Dated real cash flow and partial inventory for the extension of oe-network/1."""
import math
from math import fsum
from bounds import fields,integer,num,need,near,sha
from physical import validate_site,recovery
from openenviro.landfill_gas import project_landfill_gas,LandfillGasWasteYear
from network import validate
from places import geography,arc

METRICS={'npc':'EUR','capex':'EUR','opex':'EUR undiscounted','climate':'kg CO2e',
         'product':'wet t','stored':'wet t','water':'m3 withdrawn',
         'freight':'loaded t km','net':'kWh over operation'}
MAXIMIZE={'product','net'}


class Study:
    """Read-only inputs. No project owner and no persistence."""
    def __init__(self,spec,site,years):
        from copy import deepcopy
        from openenviro.fleet import TransferInput,calculate_transfer
        spec,site,years=deepcopy((spec,site,years))
        fields(spec,'schema network prices geo')
        need(spec['schema']=='oe-periods/1','study version')
        self.n=n=validate(spec['network'])
        self.p=p=spec['prices']
        self.s=site
        self.geo=spec['geo']
        self.options=n['options']
        self.loads=n['loads']
        self.years=years
        self.h=h=n['years']
        self.days=n['days']
        self.source=sha([spec,site,years])
        self.spec=spec
        target=validate_site(site)
        fields(p,'basis currency priceYear productEURt storedEURt sellEURkWh purchaseIndex renewalYear renewalFraction salvageFraction storageGridKWhT storageWaterM3T allocation impact minProduct')
        need(p['currency']==n['currency']=='EUR' and p['priceYear']==n['priceYear']==years[0]['year']
             and p['basis']=='constant-real','price basis')
        need(p['allocation']=='cut-off' and p['impact']=='GWP100 non-fossil CH4, partial inventory'
             and n['ch4Factor']==25.3,'climate boundary')
        need(h==len(years)==len(p['purchaseIndex']) and h<=50 and years[-1]['year']+site['gas']['afterYears']<=9999,
             'price and calculation horizons')
        for k in ('renewalFraction','salvageFraction','minProduct'):num(p[k],0,1,k)
        integer(p['renewalYear'],1,h)
        for k in ('productEURt','storedEURt','sellEURkWh','storageGridKWhT','storageWaterM3T'):
            num(p[k],0,1e5,k)
        need(n['realDiscount']<=.5 and n['gridPrice']<=1000 and n['freightPrice']<=1000 and
             n['gridKgCO2e']<=100 and n['freightKgCO2e']<=100 and not n['stress'],'numeric/legacy stress bounds')
        self.prices=[n['gridPrice']*num(x,0,100,'grid price index') for x in p['purchaseIndex']]
        self.df=[(1+n['realDiscount'])**(-t-1) for t in range(h)]
        self.routes,self.features=geography(n,self.geo)
        # The shared receiving cell must itself be admissible. An unavailable
        # direct gate cannot be bypassed by silently sending all rejects to it.
        need('L' in self.geo['sites'] and self.geo['disposal']['L']==0,'receiving cell L')
        sink=self.geo['sites']['L']
        need(not any(a<=sink[0]<=c and b<=sink[1]<=d for a,b,c,d in self.geo['exclusion']),
             'storage site excluded')
        for key,coord in self.geo['sites'].items():
            km=self.geo['disposal'][key]
            need(km>=.99*arc(coord,sink),'implausible residue km')
            if key!='L':
                self.features['features'].append(dict(type='Feature',properties=dict(role='residue schematic',
                    site=key,greatCircleKm=arc(coord,sink),declaredLoadedKm=km),
                    geometry=dict(type='LineString',coordinates=[coord,sink])))
        weights=sum(x['lots'] for x in self.loads)
        self.demands=[]
        for t,yr in enumerate(years):
            need(yr['year']==n['priceYear']+t and yr['days']==self.days,'inconsistent time basis')
            num(yr['daily'],.001,1e6,'wet t/day')
            near(yr['annual'],yr['daily']*self.days,'annual input')
            self.demands.append([yr['daily']*x['lots']/weights for x in self.loads])
        for l in self.loads:
            need(l['material']=='mixed','composition basis')
            for f in self.options:
                if (l['id'],f['id']) not in self.routes:continue
                for km in (l['km'][f['id']],self.geo['disposal'][f['site']]):
                    if km and not calculate_transfer(TransferInput(1,haul_one_way_km=km,**site['fleet'])).feasible:
                        self.routes.discard((l['id'],f['id']))
        self.total=fsum(yr['annual'] for yr in years)
        self.limit=site['land']['availableM3']*site['land']['density']/(1+site['land']['cover'])
        self.massL0=fsum(x['share']*x['L0'] for x in site['materials'])
        self.residualL0=[]
        for f in self.options:
            need(f['process'] in ('direct','mechanical') and f['product']<=target['share']
                 and (f['process']!='direct' or f['product']==0) and
                 f['other']==f['exportKWh']==f['feedKWh']==f['lossKWh']==f['ch4Kg']==0,
                 'only mechanical separation, no landfill methane in process coefficients')
            for key in ('gridKWh','co2Kg','waterM3','capacity','variable'):num(f[key],1e-12 if key=='capacity' else 0,1e6,key)
            self.residualL0.append(max(0,self.massL0-f['product']*target['L0']))
        # Unit impulse, calculated with the existing right-grid SDK. Collection and CHP
        # must be linear in gas throughput, hence no generator size constraint here.
        g=site['gas']
        self.tail=g['afterYears']
        self.unit=[x['methane_volume'] for x in project_landfill_gas(
            [LandfillGasWasteYear(1,1)],g['k'],1,g['methaneFraction'],h+self.tail, legacy_R10=True)['rows']]
        u=recovery(g,1)
        self.kwh=u['netKWh']
        self.kg=u['emittedKg']
        self.impulse=[]
        for t in range(h):
            self.impulse.append(dict(ch4=fsum(self.unit[:h+self.tail-t])*self.kg,
                 power=fsum(self.unit[:h-t])*self.kwh,
                 salePV=fsum(self.unit[y-t]*self.df[y] for y in range(t,h))*self.kwh*p['sellEURkWh']))

    def fixed(self,f):
        renewal=self.p['renewalFraction']*self.df[self.p['renewalYear']-1]
        salvage=self.p['salvageFraction']*self.df[-1]
        return dict(capex=f['capex'],opex=f['fixed']*self.h,
                    npc=f['capex']*(1+renewal-salvage)+f['fixed']*fsum(self.df))

    def per_day(self,t,i,j):
        """Lifetime coefficients contributed by 1 t/d in a particular service year."""
        n,p,d=self.n,self.p,self.days
        f=self.options[j]
        r=1-f['product']
        distance=self.loads[i]['km'][f['id']]+r*self.geo['disposal'][f['site']]
        power=f['gridKWh']+r*p['storageGridKWhT']
        cost=(f['variable']+r*p['storedEURt']+distance*n['freightPrice']+power*self.prices[t])
        impulse=self.impulse[t]
        potential=self.residualL0[j]
        ghg=(f['co2Kg']+distance*n['freightKgCO2e']+power*n['gridKgCO2e']
             +potential*impulse['ch4']*n['ch4Factor'])
        return dict(npc=d*((cost-f['product']*p['productEURt'])*self.df[t]-potential*impulse['salePV']),
            opex=d*cost,climate=d*ghg,product=d*f['product'],stored=d*r,
            water=d*(f['waterM3']+r*p['storageWaterM3T']),freight=d*distance,
            net=d*(potential*impulse['power']-power))


def ledger(st,built,flows):
    """Independent forward time accounting, not the MILP coefficient vector."""
    n,p,h=st.n,st.p,st.h
    need(len(flows)==h and len(set(built))==len(built) and set(built)<={x['id'] for x in st.options},'build ids')
    active=[f for f in st.options if f['id'] in built]
    need(len({f['site'] for f in active})==len(active),'exclusive technologies')
    start=sum(f['capex'] for f in active)
    need(start<=n['capexLimit']+1e-5,'budget')
    fixed=fsum(f['fixed'] for f in active)
    annual=[]
    seeds=[]
    def generated(t):
        return fsum(seed*st.unit[t-y] for y,seed in enumerate(seeds))
    for t,matrix in enumerate(flows):
        need(len(matrix)==len(st.loads),'source coverage')
        inbound=[]
        for i,(l,row) in enumerate(zip(st.loads,matrix)):
            need(len(row)==len(st.options),'row size')
            near(fsum(row),st.demands[t][i],'source mass')
            for j,m in enumerate(row):
                need(type(m) in (float,int) and math.isfinite(m) and m>=0,'flow')
                if m:
                    oid=st.options[j]['id']
                    need((l['id'],oid) in st.routes and oid in built,'invalid arc or unbuilt')
                    inbound.append(m*l['km'][oid]*st.days)
        loads=[fsum(row[j] for row in matrix) for j in range(len(st.options))]
        util={}
        for q,f in zip(loads,st.options):
            need(q<=f['capacity']+1e-7,'rated capacity')
            if f['id'] in built:util[f['id']]=q/f['capacity']
        pairs=list(zip([v*st.days for v in loads],st.options))
        def summ(field):return fsum(q*f[field] for q,f in pairs)
        product=summ('product')
        total=st.years[t]['annual']
        stored=fsum(q*(1-f['product']) for q,f in pairs)
        near(product+stored,total,'terminal mass')
        need(stored<=n['landfillExitLimitTDay']*st.days+1e-5 and product+1e-5>=p['minProduct']*total,'exit limits')
        haul=fsum(inbound)+fsum(q*(1-f['product'])*st.geo['disposal'][f['site']] for q,f in pairs)
        demand=summ('gridKWh')+stored*p['storageGridKWhT']
        water=summ('waterM3')+stored*p['storageWaterM3T']
        seeds.append(fsum(q*v for (q,_),v in zip(pairs,st.residualL0)))
        q=generated(t)
        electricity=q*st.kwh
        fossil=summ('co2Kg')
        transport=haul*n['freightKgCO2e']
        grid=demand*n['gridKgCO2e']
        ch4=q*st.kg
        operating=fixed+summ('variable')+stored*p['storedEURt']+haul*n['freightPrice']+demand*st.prices[t]
        replacement=start*p['renewalFraction'] if t+1==p['renewalYear'] else 0
        salvage=start*p['salvageFraction'] if t+1==h else 0
        fibre=product*p['productEURt']
        sale=electricity*p['sellEURkWh']
        net=operating+replacement-fibre-sale-salvage
        annual.append(dict(year=st.years[t]['year'],inletT=total,product=product,stored=stored,
            freight=haul,gridKWh=demand,CHPkWh=electricity,net=electricity-demand,water=water,CO2kg=fossil,
            freightCO2e=transport,gridCO2e=grid,CH4kg=ch4,gasM3=q,
            climate=ch4*n['ch4Factor']+fossil+grid+transport,
            realGridPrice=st.prices[t],opex=operating,renewal=replacement,salvage=salvage,
            fibreSales=fibre,energySales=sale,discount=st.df[t],discountedCost=net*st.df[t],utilization=util))
    def agg(k):return fsum(row[k] for row in annual)
    post=fsum(generated(y)*st.kg for y in range(h,h+st.tail))
    npc=start+agg('discountedCost')
    gross=start+fsum((a['opex']+a['renewal'])*a['discount'] for a in annual)
    metrics={k:agg(k) for k in ('opex','product','stored','freight','water','net')}
    metrics.update(npc=npc,capex=start,climate=agg('climate')+post*n['ch4Factor'])
    need(metrics['stored']<=st.limit+1e-4 and all(map(math.isfinite,metrics.values())),'landfill limit / numeric')
    div=fsum(a['inletT']*a['discount'] for a in annual)
    return dict(metrics=metrics,NPV=-npc,grossPV=gross,levelizedEURperT=npc/div,totalT=st.total,
        recoveryFraction=metrics['product']/st.total,postClosureCH4kg=post,impactPerT=metrics['climate']/st.total,
        functionalUnit='1 wet tonne of generated MSW over common service schedule',
        annual=annual,climateEndYear=annual[-1]['year']+st.tail,
        exclusions=['no avoided credits','no capital LCI','no downstream fibre use','no complete LCIA',
                    'post-closure power not priced','no separate heat credit','biogenic CO2 excluded'])


def reconcile(st,a,physical):
    for t,(r,w) in enumerate(zip(a['annual'],physical['annual'],strict=True)):
        for left,right in [('stored','wetT'),('product','productT')]:
            near(r[left],w[right],'accounting vs SDK')
        g=physical['gas'][t]
        near(r['CHPkWh'],g['netKWh'],'power')
        near(r['CH4kg'],g['emittedKg'],'released methane')
        near(r['gasM3'],g['generatedM3'],'generated methane')
    near(fsum(g['emittedKg'] for g in physical['gas'][st.h:]),a['postClosureCH4kg'],'tail')
