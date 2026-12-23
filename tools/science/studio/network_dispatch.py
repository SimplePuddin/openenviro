"""One annual material network. All alternatives are read-only and synthetic."""
from base64 import b64decode, b64encode
from datetime import date
from decimal import Decimal as D, localcontext
from math import fsum, isfinite
from pathlib import Path
import re
import subprocess

from bounds import ROOT, encode, fields, need, parse, sha
from bridge import digest
from buyer_impact import _checked
from city_desk import snapshot
from openenviro.errors import ValidationError
from openenviro.waste_to_energy import calculate_waste_to_energy
from routing_evidence import replay_document, val
from split_ad import _compare, _settings
from split_service import _annual, _divide, _options, compare
from tail_evidence import replay_tail
from thermal_review import example

SCHEMA = 'oe-city-network/1'
LIMITS = dict(thermal=10**6, lime=1000, minimum=150, ashLimit=10**9, sideLimit=10**9, grid=10**12, heat=10**12, sorting=10000)
FUEL = dict(fraction=100, lhv=150, fossil=100, chlorine=100)
CONSTANTS = {k:v for k,v in example().items() if k in (
    'excessAirRatio','boilerEfficiency','electricFractionOfRecovered','heatFractionOfRecovered',
    'heatUtilizationFraction','flyAshFraction','flyAshCaptureFraction','hclCaptureFraction',
    'so2CaptureFraction','auxElectricKwhPerT')}


def teaching(parts):
    return dict(source='OpenEnviro · Synthetic 01', asOf='2030-01-01',
                ad=dict(share='50', capacity='10', conversion='60', capture='90', chp='80',
                        water='0.1', aux='25', cakeLimit='2000', liquidLimit='3000', reactor='1000'),
                thermal='10', minimum='6', lime='25', ashLimit='500', sideLimit='0', grid='1500000',
                heat='1000000', sorting='8', feeds=[
                    dict(index=i, fraction='100', lhv='20', fossil='0', chlorine='0') for i in range(len(parts))])


def _numbers(limits, raw, prefix=''):
    result = {}
    for k, hi in limits.items():
        x = raw[k]
        need(type(x) is str and re.fullmatch(r'(?:0|[1-9][0-9]{0,12})(?:\.[0-9]{1,6})?', x)
             and D(x) <= hi, 'input:'+prefix+k)
        result[k] = D(x)
    return result


def validate(s, parts):
    fields(s, 'source asOf ad feeds '+' '.join(LIMITS))
    text = s['source']
    need(type(text) is str and 0 < len(text.strip()) <= len(text) <= 140 and text.isprintable(), 'input:source')
    try:
        need(type(s['asOf']) is str and date.fromisoformat(s['asOf']).isoformat()==s['asOf'], 'input:asOf')
    except ValueError as e:
        raise ValueError('input:asOf') from e
    cfg = _numbers(LIMITS, s)
    ad = _options(s['ad'])
    need(type(s['feeds']) is list and len(s['feeds']) == len(parts), 'feedOrder')
    feeds = []
    for i,(row,p) in enumerate(zip(s['feeds'],parts,strict=True)):
        fields(row,'index '+' '.join(FUEL))
        need(type(row['index']) is int and row['index']==i, 'feedOrder')
        fuel = _numbers(FUEL, row, f'f{i}-')
        dry = {k:val(p[k])/100 for k in 'CHONS'}
        dry['Cl'] = fuel['chlorine']/100
        dry['ash'] = 1-sum(dry.values())
        # The P inventory stays in nonvolatile solids. Only the unassigned
        # fraction may be attributed to chlorine.
        need(dry['ash'] >= val(p['P'])/100, f'input:f{i}-chlorine')
        feeds.append(dict(fuel, dry={k:float(v) for k,v in dry.items()}, moisture=val(p['water'])/100))
    return cfg,ad,feeds


def _close(left, *right):
    diff = fsum([left,*(-x for x in right)])
    need(isfinite(diff) and abs(diff) <= 1e-9*max(1,abs(left)), 'networkBalance')
    return diff


def _reactor(ad, days):
    # HRT and OLR volume requirements are both linear for the approved blend.
    s = _settings({k:float(ad[k]) for k in ('conversion','capture','chp','water','aux')})
    unit = lambda k: D(str(s[k]))
    hydraulic = 1000*(1+ad['water'])*unit('minHrtDays')/unit('slurryDensityKgPerM3')
    def bound(q):
        solids = q['bins'][0][2]/q['accepted']
        organic = 1000*solids*unit('volatileFractionOfSolids')/unit('maxOlrKgVsPerM3Day')
        return ad['reactor']*days/max(hydraulic,organic)
    return bound


def _thermal(q, tail, cfg, fuels, days, source):
    rows, feeds = [], []
    for i,(amounts,fuel) in enumerate(zip(q['parts'],fuels,strict=True)):
        direct, accepted, refused, bypass = amounts
        eligible = ((direct if tail['fallback']=='common' else D(0)) +
                    (refused+bypass if tail['spill']=='common' else D(0)))
        offer = eligible*fuel['fraction']/100
        rows.append(dict(eligible=eligible, offered=offer, biological=accepted,
                         unknown=direct+refused+bypass-eligible))
    demand = sum(r['offered'] for r in rows)
    burn = min(demand, cfg['thermal']*days)
    ratio = burn/demand if demand else D(0)
    for i,(r,fuel) in enumerate(zip(rows,fuels,strict=True)):
        take = r['offered']*ratio
        r.update(processed=take, bypass=r['offered']-take, retained=r['eligible']-take)
        if r['offered'] and burn:
            feeds.append(dict(id=f'part{i}', wetKgPerDay=float(r['offered']*1000/days),
                moistureFraction=float(fuel['moisture']), dry=fuel['dry'],
                fossilCarbonFraction=float(fuel['fossil']/100), source=source,
                heatingValue=dict(basis='DRY_LHV',mjPerKg=float(fuel['lhv']))))
    # Zero thermal load has no air, fuel, auxiliaries or implied material quality.
    daily = float(burn/days)
    fixed = CONSTANTS.copy()
    aux = fixed.pop('auxElectricKwhPerT')
    op = dict(feeds=feeds, auxiliaryFuel=None, capacityKgPerHour=float(cfg['thermal']*1000/24),
              scheduledHoursPerDay=24, availabilityFraction=1, auxElectricKwhPerDay=daily*aux,
              calciumHydroxideKgPerDay=daily*float(cfg['lime']), source=source,
              minimumWasteLhvMjPerKg=float(cfg['minimum']), **fixed) if feeds else None
    need(sum(r['eligible'] for r in rows) <= q['common']+D('1e-65'), 'networkBalance')
    return rows, op


def _engines(ops):
    selected = [op for op in ops if op]
    if not selected:
        return [None]*len(ops)
    try:
        py = [calculate_waste_to_energy(op) for op in selected]
    except ValidationError as exc:
        raise ValueError('thermalInput') from exc
    try:
        worker = subprocess.run(['node','--import','./tools/connect/deny_net.mjs',
                                str(Path(__file__).with_suffix('.mjs'))], cwd=ROOT, input=encode(selected),
                                timeout=30, capture_output=True, check=True)
        _compare(py, parse(worker.stdout,16*1024*1024))
    except (ValueError,OSError,subprocess.SubprocessError) as exc:
        raise ValueError('thermalParity') from exc
    results = iter(py)
    return [next(results) if op else None for op in ops]


def _outputs(w, days, rows, op):
    out = dict(eligible=sum(r['eligible'] for r in rows), offered=sum(r['offered'] for r in rows),
               processed=sum(r['processed'] for r in rows))
    burn = float(out['processed'])
    y = {k:float(v) for k,v in out.items()}
    y['bypass'] = float(sum(r['bypass'] for r in rows))
    y['streams'] = [{k:float(v) for k,v in row.items()} for row in rows]
    for row in y['streams']:
        _close(row['eligible'],row['processed'],row['retained'])
        _close(row['offered'],row['processed'],row['bypass'])
    if w:
        scale = days/1000
        c,p,e = w['combustion'],w['cleaning'],w['energy']
        need(e['thresholdStatus']=='MEETS_DECLARED_MINIMUM' and e['wasteLhvMjPerKgAsReceived']>0, 'thermalLhv')
        _close(burn, w['throughput']['processedWetKgPerDay']*scale)
        for r,a in zip(w['feeds'],op['feeds'],strict=True):
            need(r['id']==a['id'],'feedOrder')
            _close(y['streams'][int(r['id'][4:])]['processed'], r['processedWetKgPerDay']*scale)
        y.update(wetLhv=e['wasteLhvMjPerKgAsReceived'],air=c['dryAirKgPerDay']*scale,
                 lime=op['calciumHydroxideKgPerDay']*scale,bottom=p['bottomAshKgPerDay']*scale,
                 apc=p['dryCleaningResidueKgPerDay']*scale,stack=p['stackGasKgPerDay']*scale,
                 dust=p['stackDustKgPerDay']*scale,fossil=c['fossilCo2KgPerDay']*scale,
                 biogenic=c['biogenicCo2KgPerDay']*scale,feedKwh=e['wasteKwhPerDay']*days,
                 electric=e['grossElectricKwhPerDay']*days,aux=e['auxElectricKwhPerDay']*days,
                 heat=e['usefulHeatKwhPerDay']*days,unused=e['unrecoveredOrUnusedKwhPerDay']*days)
    else:
        y.update(wetLhv=None, **dict.fromkeys(
            'air lime bottom apc stack dust fossil biogenic feedKwh electric aux heat unused'.split(),0.))
    y['massError'] = _close(burn+y['air']+y['lime'], y['bottom'],y['apc'],y['stack'],y['dust'])
    y['energyError'] = _close(y['feedKwh'], y['electric'],y['heat'],y['unused'])
    return y


def _bus(supply, load, cap):
    net = supply-load
    received = min(max(net,0),float(cap))
    imported, curtailed = max(-net,0), max(net-received,0)
    return dict(supply=supply,demand=load,imported=imported,delivered=received,unused=curtailed,
                error=_close(supply+imported,load,received,curtailed))


def _ledger(base, w, f, cfg, tail, routing, remaining):
    a = base['ad']
    _close(base['sorted'],f['feed'])
    sorter = (base['sorted']-f['bypass'])*float(cfg['sorting'])
    power = _bus(a['grossElectric']+w['electric'],sorter+base['blower']+a['auxElectric']+w['aux'],cfg['grid'])
    heat = _bus(a['grossHeat']+w['heat'],a['heatDemand'],cfg['heat'])
    # Dedicated joint receiver. No automatic credit or municipal disposal of ash.
    residue = w['bottom']+w['apc']
    share = min(1.,float(cfg['ashLimit'])/residue) if residue else 0.
    for k in ('bottom','apc'):
        w[k+'Sent'] = w[k]*share
        w[k+'Open'] = w[k]-w[k+'Sent']
    ash_open = w['bottomOpen']+w['apcOpen']
    need(w['processed'] <= base['common']+1e-8, 'networkBalance')
    required = max(0.,base['common']-w['processed'])
    annual = float(val(routing['capacity'])*val(routing['days']))
    rate = float((1+val(tail['cover'])/100)/val(tail['density']))
    space = float(val(tail['space']))
    gated = min(required,annual)
    placed = min(gated,remaining/rate)
    used = placed*rate
    left = max(0.,remaining-used)
    design = space-(space-left)*(1+float(val(tail['reserve'])/100))
    rejected = required-placed
    side_sent = min(a['sideMass'],float(cfg['sideLimit']))
    side_open = a['sideMass']-side_sent
    open_mass = fsum([rejected,base['unresolved'],base['cakeOpen'],base['liquidOpen'],ash_open,side_open])
    limits = [k for k in base['networkLimits'] if k!='common']
    for k,v in [('adBypass',base['spill']),('thermalBypass',w['bypass']),('cake',base['cakeOpen']),
                ('liquid',base['liquidOpen']),('ash',ash_open),('common',required-gated),('space',gated-placed),
                ('reserve',-design),('unassigned',base['unresolved']),('side',side_open),
                ('grid',power['unused']),('heat',heat['unused'])]:
        if v>0:
            limits.append(k)
    # Gas mass crosses the boundary before CHP. Combustion air for CHP is
    # outside it. Stock and product routing appear exactly once.
    incoming = fsum([base['generated'],base['opening'],base['addition'],a['addedWater'],w['air'],w['lime']])
    outgoing = fsum([base['received'],base['otherProducts'],base['sold'],base['closing'],
                     base['loss'],base['removed'],placed,open_mass,base['cakeSent'],base['liquidSent'],
                     a['gasMass'],side_sent,w['bottomSent'],w['apcSent'],w['stack'],w['dust']])
    _close(base['accepted'],base['compost'],base['diverted'])
    _close(base['sorted'],base['received'],f['excess'],f['reject'],f['bypass'])
    _close(base['opening']+base['product'],base['sold'],base['closing'],base['overflow'])
    _close(base['compost']+base['addition'],base['product'],base['screen'],base['loss'],base['removed'])
    _close(base['common'],w['processed'],placed,rejected)
    _close(remaining,left,used)
    _close(a['fuel']+w['feedKwh']+power['imported']+heat['imported'],a['rejectedHeat'],w['unused'],
           *(bus[k] for bus in (power,heat) for k in ('demand','delivered','unused')))
    return dict(year=base['year'],generated=base['generated'],gates=limits,incoming=incoming,outgoing=outgoing,
                error=_close(incoming,outgoing),openMass=open_mass,sideSent=side_sent,sideOpen=side_open,sorting=sorter,sortBypass=f['bypass'],
                before=base['common'],baseline=base['baseline']['common'],required=required,capacity=annual,
                placed=placed,gateOpen=required-gated,spaceOpen=gated-placed,blocked=rejected,occupied=used,
                remaining=left,designMargin=design,thermal=w,electric=power,heat=heat,ad=a,
                material={k:base[k] for k in ('sorted received otherProducts accepted requested diverted spill compost '
                    'cakeSent cakeOpen liquidSent liquidOpen reactorMargin blower product screen sold opening closing '
                    'returned overflow open unresolved addition loss removed').split()})


def _run(view, info, s):
    state = snapshot(view)
    t,r,parts = state['tail'],state['routing'],state['flow']['parts']
    days = info['days']
    cfg,ad,fuels = validate(s,parts)
    source = dict(kind='SYNTHETIC',citation=s['asOf']+' · '+s['source'])
    with localcontext() as ctx:
        ctx.prec = 90
        current = replay_tail(state)
        original = _checked(view,replay_document(state['doc'])['annual'])
        branched,gas = _divide(state,current,ad,days,volume_limit=_reactor(ad,days))
        requests = [_thermal(q,t,cfg,fuels,days,source) for q in current]
        results = _engines([op for rows,op in requests])
        gate = r['sites']['ABCDEF'.index(info['gate'])]
        remaining = float(val(t['space']))
        years = []
        for q,b,p,a,f,(rows,op),w in zip(current,original,branched,gas['years'],
                                         view['flowStudy']['years'],requests,results,strict=True):
            _close(float(q['residual']),float(q['accepted']),*[float(q['bins'][i][0]) for i in (1,2)])
            _close(float(q['residual']),f['excess'],f['reject'],f['bypass'])
            result = _annual(q,q['generated']*val(gate['share'])/100,b,p,a,ad)
            need(result['reactorMargin']>=-1e-8,'networkBalance')
            year = _ledger(result,_outputs(w,days,rows,op),f,cfg,t,r,remaining)
            remaining = year['remaining']
            years.append(year)
    report = dict(schema=SCHEMA, basis=info['basis'], days=days, years=years, settings=s,
                  sources={k:state[k]['source'] for k in ('routing','flow','tail','plant')},
                  kind='SYNTHETIC_SCREENING',projectWritten=False,adModel=gas['assumptions'],wteModel=CONSTANTS,
                  firstBlocked=next((y['year'] for y in years if y['blocked']>0),None),
                  firstOpen=next((y['year'] for y in years if y['openMass']>0),None))
    report['proof'] = sha(report)
    return report


def _columns(row, prefix=''):
    for k,v in row.items():
        name = prefix+k
        if isinstance(v,dict):
            yield from _columns(v,name+'_')
        elif k=='streams':
            for i,stream in enumerate(v):
                yield from _columns(stream,'part'+str(i)+'_')
        elif k=='gates':
            yield name,'|'.join(v)
        elif type(v) in (int,float) or v is None:
            yield name,'' if v is None else str(v)


def _export(r, kind):
    if kind=='json':
        data = dict(schema=SCHEMA, basis=r['basis'], settings=r['settings'])
        return encode(dict(data,checksum=sha(data)))
    need(kind=='csv','networkFile')
    rows = [dict(_columns(y)) for y in r['years']]
    header = ','.join(rows[0])+',basis,settingsSha256'
    return ('\r\n'.join([header,*[','.join(y.values())+','+r['basis']+','+sha(r['settings'])
                                    for y in rows]])+'\r\n').encode()


def dispatch(desk,q):
    op = q['op']
    fields(q,'op id revision'+{'network-context':'','network-run':' basis recovery settings confirm',
           'network-export':' basis recovery settings confirm proof format','network-replay':' basis recovery data'}[op])
    info = compare(desk,dict(op='split-context',id=q['id'],revision=q['revision']))
    view = desk.current(q['id'],q['revision'])['current']
    parts = view['flow']['parts']
    if op=='network-context':
        return dict(info,parts=[p['name'] for p in parts],teaching=teaching(parts),constants=CONSTANTS)
    need(q['basis']==info['basis'] and q['recovery']==info['recovery'],'conflict')
    if op=='network-replay':
        try:
            need(type(q['data']) is str and len(q['data'])<=32768,'size')
            data = parse(b64decode(q['data'],validate=True),24576)
            fields(data,'schema basis settings checksum')
            check = data.pop('checksum')
            need(check==sha(data) and data['schema']==SCHEMA and data['basis']==info['basis'],'checksum')
            validate(data['settings'],parts)
            return data['settings']
        except (ValueError,TypeError,UnicodeError) as e:
            raise ValueError('networkFile') from e
    need(q['confirm'] is True,'consent')
    report = _run(view,info,q['settings'])
    if op=='network-run':
        return report
    need(q['proof']==report['proof'],'conflict')
    raw = _export(report,q['format'])
    return dict(data=b64encode(raw).decode(),sha256=digest(raw))
