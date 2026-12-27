"""Read-only landfill operation and aftercare on a verified connected city."""
from base64 import b64decode, b64encode
from calendar import isleap, monthrange
from dataclasses import asdict
from datetime import date
from decimal import Decimal as D
from math import fsum, isfinite
from pathlib import Path
import re
import subprocess

from bounds import ROOT, encode, fields, need, parse, sha
from bridge import digest
from methane_comparison import REFERENCE
from network_dispatch import _run, _bus
from city_desk import snapshot
from openenviro.errors import ValidationError
from openenviro.landfill_gas import LandfillGasWasteYear, project_landfill_gas
from openenviro.leachate import calculate_water_balance, screen_leachate_treatment
from openenviro.methane import (EnergyRecoveryAssumptions, MethaneManagementAssumptions,
                                calculate_integrated_energy_recovery)
from routing_evidence import val
from split_service import compare

SCHEMA = 'oe-landfill-link/1'
WATER = 'area rain evap runoff external initial storage drain collection capacity days recovery cod removal transfer specific'.split()
NUMERIC = dict.fromkeys(WATER,10**6)
NUMERIC.update(cells=8, capDepth=10, lastIntake=9999, after=50, closedRunoff=100, closedDrain=100,
               monthlyDrain=100, monthlyClosed=100, nitrogen=10**6, nRemoval=100, nTransfer=100,
               k=1, l0=1000, capture=100, oxidation=100, cappedOx=100, engineShare=100,
               generator=10**6, availability=100, collectFrom=9999, collectTo=9999, days=365)
NUMERIC.update(dict.fromkeys('runoff drain collection recovery removal transfer'.split(),100))
WHOLE = {'cells','days','lastIntake','after','collectFrom','collectTo'}
MODES = ('FOD-R10/1','FOD-L10/1')


def _defaults(tail, info):
    water=tail['water']
    base={k:water[k].replace(',','.') if water else '' for k in WATER}
    return dict(base,source='OpenEnviro · Synthetic landfill 01',asOf='2030-01-01',
                cells='4',capDepth='0.6',lastIntake=str(info['lastYear']),after=str(min(10,9999-info['lastYear'])),
                closedRunoff='65',closedDrain='25',monthlyDrain='10',monthlyClosed='5',
                step='annual',rainWeights='12 11 10 8 7 4 3 3 6 10 12 14',etWeights='2 3 5 8 11 14 16 15 11 8 4 3',
                nitrogen='80',nRemoval='70',nTransfer='50',k='0.05',l0='100',capture='75',
                oxidation='10',cappedOx='20',engineShare='80',generator='300',availability='90',
                collectFrom=str(min(info['firstYear']+2,info['lastYear'])),collectTo=str(min(9999,info['lastYear']+10)),
                mode=MODES[0])


def _number(raw,k,limit):
    need(type(raw) is str and re.fullmatch(r'(?:[0-9]{1,7}(?:\.[0-9]{1,6})?|\.[0-9]{1,6})',raw)
         and D(raw)<=limit,'siteInput:'+k)
    return float(raw)


def _controls(s, info, space):
    fields(s,'source asOf step mode rainWeights etWeights '+' '.join(NUMERIC))
    need(type(s['source']) is str and 0<len(s['source'])<=160 and s['source'].strip()==s['source']
         and s['source'].isprintable(),'siteInput:source')
    try:
        need(type(s['asOf']) is str and date.fromisoformat(s['asOf']).isoformat()==s['asOf'],'siteInput:asOf')
    except ValueError as exc:
        raise ValueError('siteInput:asOf') from exc
    cfg={k:_number(s[k],k,l) for k,l in NUMERIC.items()}
    for k in WHOLE:
        need(cfg[k].is_integer() and (cfg[k]>0 or k in ('after','days')),'siteInput:'+k)
        cfg[k]=int(cfg[k])
    need(cfg['area']>0,'siteInput:area')
    need(cfg['area']*cfg['capDepth']<=space,'siteInput:capDepth')
    need(info['firstYear']<=cfg['lastIntake']<=info['lastYear'],'siteInput:lastIntake')
    need(info['lastYear']+cfg['after']<=9999,'siteInput:after')
    need(cfg['collectTo']>=cfg['collectFrom'],'siteInput:collectTo')
    need(s['step'] in ('annual','monthly'),'siteInput:step')
    need(s['mode'] in MODES,'siteInput:mode')
    for key in ('rainWeights','etWeights'):
        raw=s[key]
        need(type(raw) is str and len(raw)<=180 and raw.isprintable() and len(raw.split())==12,'siteInput:'+key)
        weights=[_number(x,key,10**6) for x in raw.split()]
        total=fsum(weights)
        need(total>0,'siteInput:'+key)
        cfg[key]=[x/total for x in weights]
    return dict(cfg,step=s['step'],mode=s['mode'])


def _balance(left,*right):
    delta=fsum([left,*(-x for x in right)])
    need(isfinite(delta) and abs(delta)<=1e-9*max(1,abs(left)),'siteBalance')
    return delta


def _capacity(physical, cfg, network):
    """Sequential equal plan-area cells. Reserve final cap before admitting waste."""
    n=cfg['cells']
    area=cfg['area']/n
    cap=cfg['area']*cfg['capDepth']
    gross=physical['space']
    cell=(gross-cap)/n
    density=physical['density']
    daily=physical['cover']/100
    need(density>0 and cell>=0,'siteCapacity')
    free=[cell]*n
    opened=[False]*n
    closed=[False]*n
    # Cell 1 is commissioned at the beginning even in an idle first year.
    years=[]
    used=0.
    for i in range(len(network)+cfg['after']):
        item=network[i] if i<len(network) else None
        year=network[0]['year']+i
        if item:
            need(year==item['year'],'siteYears')
        offered=item['placed'] if item else 0.
        required=item['required'] if item else 0.
        demand=offered/density*(1+daily)
        available=fsum(free)
        fill=min(available,demand) if year<=cfg['lastIntake'] else 0.
        accepted=offered if fill==demand else min(offered,fill*density/(1+daily))
        waste=accepted/density
        cover=waste*daily
        left=fill
        states=[]
        new=sealed=0
        for j in range(n):
            take=min(left,free[j])
            if not opened[j] and (take>0 or not i and not j):
                opened[j]=True
                new+=1
            states.append('closed' if closed[j] else 'active' if opened[j] else 'unused')
            left-=take
            free[j]-=take
            if fill==available:
                free[j]=0.
            if opened[j] and not closed[j] and (free[j]==0 or year>=cfg['lastIntake']):
                sealed+=1
                closed[j]=True
        _balance(fill,waste,cover)
        _balance(available,fill,fsum(free))
        used+=fill
        placed_cap=cap*sum(closed)/n
        reserved=cap-placed_cap
        unused=fsum(free)
        margin=unused-used*physical['reserve']/100
        volume_error=_balance(gross,used,placed_cap,reserved,unused)
        cut=offered-accepted
        refused=required-accepted
        _balance(required,accepted,cut,item['blocked'] if item else 0.)
        years.append(dict(year=year,states=states,required=required,networkPlaced=offered,
             upstreamBlocked=item['blocked'] if item else 0.,extraBlocked=cut,blocked=refused,placed=accepted,
             allOpen=(item['openMass'] if item else 0.)+cut,wasteVolume=waste,dailyCover=cover,
             capAdded=area*sealed*cfg['capDepth'],capInstalled=placed_cap,capReserved=reserved,
             linerAdded=new*area,liner=sum(opened)*area,activeArea=area*states.count('active'),
             closedArea=area*states.count('closed'),unusedArea=area*states.count('unused'),
             occupied=used+placed_cap,remaining=unused,designMargin=margin,volumeError=volume_error,
             closedAtEnd=year>=cfg['lastIntake'] or unused==0))
    return years


def _parity(task, expected):
    """The private worker calls the unmodified TypeScript SDK with equivalent inputs."""
    try:
        p=subprocess.run(['node','--import','./tools/connect/deny_net.mjs',str(Path(__file__).with_suffix('.mjs'))],
                         cwd=ROOT,input=encode(task),capture_output=True,timeout=40,check=True)
        actual=parse(p.stdout,16*1024*1024)
        _compare(expected,actual)
    except (ValueError,subprocess.SubprocessError,OSError) as e:
        raise ValueError('siteParity') from e


def _compare(a,b):
    if type(a) is dict:
        need(type(b) is dict and a.keys()==b.keys(),'parity fields')
        for k in a:
            _compare(a[k],b[k])
    elif type(a) is list:
        need(type(b) is list and len(a)==len(b),'parity rows')
        for x,y in zip(a,b,strict=True):
            _compare(x,y)
    elif type(a) in (int,float):
        need(type(b) in (int,float) and isfinite(a) and isfinite(b) and
             abs(a-b)<=1e-7+1e-10*max(abs(a),abs(b)),'parity number')
    else:
        need(type(a)==type(b) and a==b,'parity type')


def _surfaces(y,c,month):
    annual=month is None
    fraction=1. if annual else monthrange(y['year'],month)[1]/(365+isleap(y['year']))
    share=c['area']/c['cells']
    rain=c['rain']*(1 if annual else c['rainWeights'][month-1])
    et=c['evap']*(1 if annual else c['etWeights'][month-1])
    count=c['cells']-y['states'].count('unused')
    surfaces=[]
    for j,state in enumerate(y['states']):
        sealed=state=='closed'
        active=state!='unused'
        d=('closedDrain' if sealed else 'drain') if annual else ('monthlyClosed' if sealed else 'monthlyDrain')
        surfaces.append(dict(id='cell'+str(j+1),state='closed' if sealed else 'active',
             area_m2=share if active else 0.,precipitation_mm=rain,evapotranspiration_demand_mm=et,
             runoff_fraction=c['closedRunoff' if sealed else 'runoff']/100,
             external_water_m3=c['external']*fraction/count if active else 0.,
             storage_capacity_m3=c['storage']/c['cells'] if active else 0.,
             drainage_fraction=c[d]/100,collection_fraction=c['collection']/100))
    return dict(year=y['year'],month=month,surfaces=surfaces)


def _period(w,t):
    out={k:w[v] for k,v in dict(initial='initial_storage_m3',rain='precipitation_m3',runoff='runoff_m3',
        infiltration='infiltration_m3',evap='actual_evapotranspiration_m3',external='external_water_m3',
        stored='final_storage_m3',drainage='drainage_m3',collected='collected_m3',leakage='leakage_m3').items()}
    for k in ('capacity','treated','bypass','recovered','concentrate'):
        out[k]=t[k+'_volume_m3']
    out['waterError']=_balance(out['initial']+out['rain']+out['external'],*(out[k] for k in
        ('evap','runoff','stored','leakage','bypass','recovered','concentrate')))
    _balance(out['drainage'],out['collected'],out['leakage'])
    _balance(out['collected'],out['treated'],out['bypass'])
    for p in t['pollutants']:
        prefix=p['id']
        mass=[p[k+'_load_kg'] for k in ('influent','bypass','recovered','concentrate','residual')]
        for k,x in zip(('In','Bypass','Recovered','Concentrate','Residual'),mass,strict=True):
            out[prefix+k]=x
        out[prefix+'Error']=_balance(*mass)
    return out


def _water(years,c):
    monthly=c['step']=='monthly'
    carry=[dict(id='cell'+str(j+1),initial_storage_m3=c['initial'] if j==0 else 0.) for j in range(c['cells'])]
    pollutants=[dict(id=label,influent_concentration_mg_l=c[concentration],removal_fraction=c[diversion]/100,
                     residual_transfer_fraction=c[transfer]/100)
                for label,concentration,diversion,transfer in [('cod','cod','removal','transfer'),
                                                               ('nh3n','nitrogen','nRemoval','nTransfer')]]
    history=[]
    prior=c['initial']
    # Whole-year blocks keep memory and parity payloads bounded for long studies.
    for start in range(0,len(years),20):
        group=years[start:start+20]
        periods=[_surfaces(y,c,m) for y in group for m in (range(1,13) if monthly else (None,))]
        data=dict(time_step=c['step'],surfaces=carry,periods=periods)
        water=calculate_water_balance(data)
        carry=[dict(id=r['id'],initial_storage_m3=r['storage_m3']) for r in water['final_storage']]
        inflow=[]
        for w in water['rows']:
            days=c['days']*w['days']/(365+isleap(w['year'])) if monthly else c['days']
            inflow.append(dict(year=w['year'],month=w['month'],influent_volume_m3=w['collected_m3'],
                          capacity_m3_per_day=c['capacity'],operating_days=days,
                          water_recovery_fraction=c['recovery']/100,pollutants=pollutants))
        treatment=dict(time_step=c['step'],periods=inflow)
        treated=screen_leachate_treatment(treatment)
        _parity(dict(water=data,treatment=treatment),dict(water=water,treatment=treated))
        for w,t in zip(water['rows'],treated['rows'],strict=True):
            p=_period(w,t)
            _balance(prior,p['initial'])
            prior=p['stored']
            if monthly:
                history.append(dict(year=w['year'],month=w['month'],**p))
        for y,w,t in zip(group,water['annual'],treated['annual'],strict=True):
            need(w['complete_year'] and t['complete_year'] and y['year']==w['year']==t['year'],'siteYears')
            r=_period(w,t)
            _balance(c['external'],r['external'])
            _balance((y['activeArea']+y['closedArea'])*c['rain']/1000,r['rain'])
            _balance(r['codIn'],r['collected']*c['cod']/1000)
            _balance(r['nh3nIn'],r['collected']*c['nitrogen']/1000)
            y.update(water=r,treatmentKwh=r['treated']*c['specific'])
    return history


def _gas(years,c,network):
    """Both timing columns use exactly the same history. Route the chosen column once."""
    city=network['years']
    masses=[y['placed'] for y in years[:len(city)]]
    intake=[LandfillGasWasteYear(y['year'],m) for y,m in zip(city,masses,strict=True)]
    gas=project_landfill_gas(intake,c['k'],c['l0'],end_year=years[-1]['year'], legacy_R10=True)
    worksheet=project_landfill_gas(intake,c['k'],c['l0'],end_year=years[-1]['year'])
    _balance(fsum(masses),gas['total_accepted_mass'])
    legacy=c['mode']==MODES[0]
    lefts,operations,results=[],[],[]
    for i,(y,r) in enumerate(zip(years,gas['rows'],strict=True)):
        _balance(y['placed'],r['accepted_mass'])
        left=worksheet['rows'][i]['methane_volume']
        lefts.append(left)
        right=r['methane_volume']
        selected=right if legacy else left
        post=i>0 and years[i-1]['closedAtEnd']
        collect=c['collectFrom']<=y['year']<=c['collectTo']
        a=MethaneManagementAssumptions(collection_fraction=c['capture']/100 if collect else 0.,
              cover_oxidation_fraction=c['cappedOx' if post else 'oxidation']/100,
              energy_fraction_of_collected=c['engineShare']/100)
        e=EnergyRecoveryAssumptions(availability_fraction=c['availability']/100,installed_capacity_kw=c['generator'],
              electricity_price_per_mwh=None,useful_heat_price_per_mwh=None,
              variable_cost_per_gross_mwh=None,fixed_annual_cost=None)
        operations.append(dict(management=asdict(a),energy={k:v for k,v in asdict(e).items() if v is not None}))
        x=calculate_integrated_energy_recovery(selected,a,e)
        results.append(x)
        v,p=x['adjusted_management']['volumes'],x['energy']
        g=dict(legacy=right,worksheet=left,delta=left-right,generated=selected,
               collected=v['collected_methane'],oxidized=v['oxidized_methane'],emitted=v['emitted_methane'],
               fugitive=v['fugitive_methane'],toEngine=v['energy_feed_methane'],toFlare=v['flare_feed_methane'],
               rerouted=x['methane_rerouted_to_flare'],slip=v['collected_slip_methane'],destroyed=v['destroyed_methane'],
               fuelKwh=p['fuel_energy_mwh']*1000,grossKwh=p['gross_electricity_mwh']*1000,
               auxKwh=p['parasitic_electricity_mwh']*1000,netKwh=p['net_electricity_mwh']*1000,
               usefulHeat=p['useful_heat_mwh']*1000,wasteHeat=p['unutilized_heat_mwh']*1000,
               unconverted=p['unconverted_fuel_energy_mwh']*1000)
        g['gasError']=_balance(selected,g['oxidized'],g['emitted'],g['destroyed'])
        _balance(g['collected'],g['toFlare'],g['toEngine'])
        _balance(g['emitted'],g['slip'],g['fugitive'])
        _balance(g['fuelKwh'],g['grossKwh'],g['usefulHeat'],g['wasteHeat'],g['unconverted'])
        _balance(g['grossKwh'],g['netKwh'],g['auxKwh'])
        y.update(gas=g,afterClosure=post)
        for k,cap,addition,load in [('electric','grid',g['netKwh'],y['treatmentKwh']),('heat','heat',g['usefulHeat'],0.)]:
            prior=city[i][k] if i<len(city) else dict(supply=0.,demand=0.)
            y[k]=_bus(prior['supply']+addition,prior['demand']+load,network['settings'][cap])
    _parity(dict(gas=dict(waste=[asdict(row) for row in intake],decay_rate=c['k'],methane_potential=c['l0'],
                        methane_fraction=.5,end_year=years[-1]['year']),operations=operations,
                        legacy=legacy),dict(gas=gas,yearly=results,worksheet=lefts))


def _physical(tail):
    return {k:float(val(tail[k])) for k in ('space','density','cover','reserve')}


def _basis(info,network):
    return sha(dict(basis=info['basis'],settings=network['settings']))


def calculate(tail,info,network,s):
    physical=_physical(tail)
    c=_controls(s,info,physical['space'])
    years=_capacity(physical,c,network['years'])
    try:
        months=_water(years,c)
        _gas(years,c,network)
    except ValidationError as e:
        raise ValueError('siteInput') from e
    peak=max(years,key=lambda y:y['gas']['generated'])
    report=dict(schema=SCHEMA,networkBasis=_basis(info,network),physical=physical,settings=s,years=years,months=months,
           firstBlocked=next((y['year'] for y in years if y['blocked']>0),None),
           firstBypass=next((y['year'] for y in years if y['water']['bypass']>0),None),
           closed=next((y['year'] for y in years if y['closedAtEnd']),None),
           peak=peak['year'] if peak['gas']['generated']>0 else None,
           kind='SYNTHETIC_SCREENING',reference=REFERENCE,projectWritten=False,externalAcceptance='NOT_ASSERTED')
    return dict(report,proof=sha(report))


def _columns(row,prefix=''):
    for k,v in row.items():
        name=prefix+k
        if isinstance(v,dict):
            yield from _columns(v,name+'_')
        elif k=='states':
            yield name,'|'.join(v)
        elif type(v) is bool:
            yield name,str(int(v))
        else:
            need(type(v) in (int,float) and isfinite(v),'siteBalance')
            yield name,str(v)


def _export(r,kind):
    if kind=='json':
        data={k:r[k] for k in ('schema','networkBasis','settings')}
        return encode(dict(data,checksum=sha(data)))
    need(kind=='csv' or kind=='months' and r['months'],'siteFile')
    rows=r['years'] if kind=='csv' else r['months']
    suffix=','+r['networkBasis']+','+sha(r['settings'])
    header=','.join(dict(_columns(rows[0])))+',networkBasis,settingsSha256'
    return ('\r\n'.join([header,*[','.join(v for _,v in _columns(row))+suffix for row in rows]])+'\r\n').encode()


def analyze(desk,q):
    op=q['op']
    fields(q,'op id revision basis recovery network networkProof'+{'site-context':'','site-run':' settings confirm',
        'site-export':' settings confirm proof format','site-replay':' data'}[op])
    info=compare(desk,dict(op='split-context',id=q['id'],revision=q['revision']))
    view=desk.current(q['id'],q['revision'])['current']
    need(q['basis']==info['basis'] and q['recovery']==info['recovery'],'conflict')
    if op in ('site-run','site-export'):
        need(q['confirm'] is True,'consent')
    network=_run(view,info,q['network'])
    need(q['networkProof']==network['proof'],'conflict')
    tail=snapshot(view)['tail']
    physical=_physical(tail)
    if op=='site-context':
        return dict(physical=physical,defaults=_defaults(tail,info),waterSource=tail['source'] if tail['water'] else None,
                    first=info['firstYear'],last=info['lastYear'])
    if op=='site-replay':
        try:
            need(type(q['data']) is str and len(q['data'])<=32768,'size')
            data=parse(b64decode(q['data'],validate=True),24576)
            fields(data,'schema networkBasis settings checksum')
            check=data.pop('checksum')
            need(check==sha(data) and data['schema']==SCHEMA and data['networkBasis']==_basis(info,network),'checksum')
            _controls(data['settings'],info,physical['space'])
            return data['settings']
        except (ValueError,TypeError,UnicodeError) as e:
            raise ValueError('siteFile') from e
    report=calculate(tail,info,network,q['settings'])
    if op=='site-run':
        return report
    need(q['proof']==report['proof'],'conflict')
    raw=_export(report,q['format'])
    return dict(data=b64encode(raw).decode(),sha256=digest(raw))
