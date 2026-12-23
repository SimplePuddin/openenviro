"""Read-only alternative for an approved receiver. No project mutations or cost credits."""
from decimal import Decimal as D, localcontext
from math import fsum, isfinite
import re

from bounds import fields, need, sha
from buyer_impact import _checked
from city_desk import pack, snapshot
from bridge import digest
from outlet_evidence import settle, validate_outlet
from plant_evidence import _process, _settings
from routing_evidence import replay_document, val
from split_ad import run_ad
from tail_evidence import replay_tail


LIMITS = dict(share=100, capacity=10**6, conversion=100, capture=100, chp=100,
              water=10, aux=10000, cakeLimit=10**9, liquidLimit=10**9, reactor=10**9)
ELEMENTS = ('C', 'H', 'O', 'N', 'S')


def _options(raw):
    fields(raw, ' '.join(LIMITS))
    config = {}
    for name, limit in LIMITS.items():
        s = raw[name]
        need(type(s) is str and re.fullmatch(r'(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,6})?', s)
             and D(s) <= limit, 'input:'+name)
        config[name] = D(s)
    return config


def _amount(x):
    y = float(x)
    need(isfinite(y) and (x == 0 or y != 0), 'invalidFeed')
    return y


def _context(view, state, recovery):
    doc = state['doc']
    years = [row['year'] for row in view['plantStudy']['years']]
    # A separate copy with the same physical inputs can reuse the controls.
    # Any edited parameters, provenance, routing, receiver or buyer invalidate them.
    basis = sha(dict(state, doc=dict(doc, id='', revision=0, title='')))
    plant, tail = state['plant'], state['tail']
    days = val(tail['days'])
    need(1 <= days <= 366 and days == int(days), 'invalidFeed')
    synthetic = (any(state[k]['kind'] == 'synthetic' for k in ('plant', 'tail', 'flow', 'routing'))
                 or any(p['source'] == 'synthetic' for p in doc['parameters'].values()))
    return dict(id=doc['id'], revision=doc['revision'], title=doc['title'], basis=basis, recovery=recovery,
                receiver=plant['receiver'], gate=plant['gate'], kind='synthetic' if synthetic else 'declared',
                source=tail['source'], days=int(days), designYear=doc['parameters']['designYear']['value'],
                firstYear=years[0], lastYear=years[-1], years=years)


def _divide(state, upstream, cfg, days, *, volume_limit=None):
    """Take the AD share of every constituent of the accepted blend, after upstream limits."""
    n = _settings(state['plant'], state['tail'])
    branched, feeds, process, diverted = [], [], [], []
    for q in upstream:
        wet = q['accepted']
        target = wet*cfg['share']/100
        take = min(target, cfg['capacity']*days)
        if volume_limit is not None and take:
            take = min(take, volume_limit(q))
        ratio = take/wet if wet else D(0)
        mix = q['bins'][0]
        to_ad = [x*ratio for x in mix]
        to_compost = [x*(1-ratio) for x in mix]
        for x, left, right in zip(mix, to_ad, to_compost, strict=True):
            need(abs(x-left-right) <= x*D('1e-70'), 'invalidFeed')
        feeds.append(dict(year=q['year'], wet=_amount(take), water=_amount(to_ad[1]),
                          dry=_amount(to_ad[2]), bio=_amount(to_ad[10]),
                          **{e: _amount(to_ad[j]) for j, e in enumerate(ELEMENTS, 3)}))
        branched.append(dict(q, accepted=wet-take, bins=[to_compost, *q['bins'][1:]],
                             kwh=q['kwh']*(1-ratio), total=None))
        diverted.append(take)
        process.append(_process(n, branched[-1], D(days)))
    compost = settle(state['routing'], state['tail'], branched, process, validate_outlet(state['plant']),
                     diverted=diverted)
    ad = run_ad(feeds, days, {k: float(cfg[k]) for k in ('conversion', 'capture', 'chp', 'water', 'aux')})
    return compost, ad


def _receiver(mass, capacity):
    sent = min(mass, float(capacity))
    return sent, mass-sent


def _annual(q, sorted_mass, base, plant, ad, cfg):
    year = q['year']
    need(ad['year'] == year == base['year'] == plant['year'], 'invalidFeed')
    requested = q['accepted']*cfg['share']/100
    diverted = q['accepted']-plant['feed']
    spill = requested-diverted
    need(spill >= 0 and _amount(diverted) == ad['wet'], 'invalidFeed')
    cake, cake_open = _receiver(ad['cake'], cfg['cakeLimit'])
    liquid, liquid_open = _receiver(ad['liquid'], cfg['liquidLimit'])
    reactor = float(cfg['reactor'])-ad['volume']
    flags = []
    for code, problem in (
        ('adCapacity', spill > 0), ('reactor', reactor < 0),
        ('cake', cake_open > 0), ('liquid', liquid_open > 0),
        ('upstream', any(k not in ('area','energy','fan') for k in plant['flags'])),
        ('compost', any(k in ('area','energy','fan') for k in plant['flags'])),
        ('full', plant['remaining'] < 0), ('reserve', plant['designMargin'] < 0),
        ('unresolved', plant['uncertain'])):
        if problem:
            flags.append(code)
    # Wet city + two process water additions + prior stock. Returned compost
    # rejects already belong to common or unresolved. Never count them again.
    boundary = [_amount(q['generated']), _amount(plant['opening']), _amount(plant['addition']), ad['addedWater']]
    out = [_amount(q['received']), _amount(q['otherProducts']), cake, cake_open, liquid, liquid_open,
           ad['gasMass'], ad['sideMass'], *(_amount(plant[k]) for k in
           ('common','unresolved','loss','removed','sold','closing'))]
    residual = fsum(boundary+[-v for v in out])
    need(abs(residual) <= 1e-10*max(1, fsum(boundary)), 'invalidFeed')
    def quantities(row, names):
        return {k: _amount(row[k]) for k in names.split()}
    return dict(year=year, sorted=_amount(sorted_mass), requested=_amount(requested),
                diverted=ad['wet'], spill=_amount(spill), compost=_amount(plant['feed']),
                cakeSent=cake, cakeOpen=cake_open, liquidSent=liquid, liquidOpen=liquid_open,
                reactorMargin=reactor, flags=flags, networkLimits=plant['flags'], cityError=residual,
                blower=_amount(plant['kwh']), netElectric=ad['netElectric']-_amount(plant['kwh']),
                baseline=dict(blower=_amount(base['kwh']), status=base['status'], flags=base['flags'],
                              **quantities(base,'product sold common remaining unresolved closing designMargin')),
                ad=ad, **quantities(q,'generated received otherProducts accepted'),
                **quantities(plant,'product screen sold opening closing returned overflow open common remaining '
                             'unresolved margin occupied designMargin addition loss removed water dry area'))


def compare(desk, q):
    context = q['op'] == 'split-context'
    fields(q, 'op id revision' if context else 'op id revision basis settings')
    book = desk.current(q['id'], q['revision'])
    view = book['current']
    need('plant' in view, 'plant')
    state = snapshot(view)
    info = _context(view, state, digest(pack(book)))
    if context:
        return info
    need(q['op'] == 'feed-split' and q['basis'] == info['basis'], 'conflict')
    cfg = _options(q['settings'])
    with localcontext() as ctx:
        ctx.prec = 90
        city = replay_document(state['doc'])['annual']
        baseline = _checked(view, city)
        upstream = replay_tail({k: v for k,v in state.items() if k != 'plant'})
        compost, ad = _divide(state, upstream, cfg, info['days'])
        gate = state['routing']['sites']['ABCDEF'.index(info['gate'])]
        rows = [_annual(y, y['generated']*val(gate['share'])/100, b, p, a, cfg)
                for y,b,p,a in zip(upstream, baseline, compost, ad['years'], strict=True)]
    first = lambda test: next((r['year'] for r in rows if test(r)), None)
    info.update(schema='oe-feed-split/1', settings=q['settings'].copy(), years=rows,
                assumptions=ad['assumptions'], scenario='SYNTHETIC_SCREENING', projectWritten=False,
                units=dict(mass='t/year', gas='dry Nm3/year', energy='kWh/year', space='m3', area='m2',
                           capacity='wet t/operating day', water='t/t', aux='kWh/t', fractions='%'),
                sources={k: state[k]['source'] for k in ('routing','flow','tail','plant')},
                firstLimit=first(lambda r: r['flags']),
                firstShortfall=first(lambda r: r['cakeOpen'] or r['liquidOpen']),
                firstFull=first(lambda r: r['remaining'] < 0),
                baselineFirstFull=first(lambda r: r['baseline']['remaining'] < 0))
    return info
