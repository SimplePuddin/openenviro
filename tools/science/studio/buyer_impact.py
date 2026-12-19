"""Compare the same approved city with and without its compost offtake contract."""
from decimal import Decimal, localcontext
from math import isfinite

from bounds import encode, fields, need
from city_desk import adapter, pack, snapshot
from city_format import read_history
from plant_evidence import MARKET, PROCESS, _compare, replay_plant
from routing_evidence import replay_document, sha, val


MODEL = 'compost-receiver-v1'
CASE = ('feed screen product opening available sold closing overflow returned open common '
        'unresolved margin occupied remaining designMargin uncertain status sale flags '
        'revenue waterCost haul disposal total net').split()


def _basis(state):
    """Every input, including source text and identity, must agree except for the buyer."""
    return encode(dict(state, doc=dict(state['doc'], revision=0),
                       plant=dict(state['plant'], buyer=None)))


def _prior(history):
    basis = _basis(history['current'])
    # Revisions increase even on undo. A more recent contract can be on the redo stack.
    candidates = (s for side in ('past', 'future') for s in history[side]
                  if s.get('plant', {}).get('buyer') is not None and _basis(s) == basis)
    prior = max(candidates, key=lambda s: s['doc']['revision'], default=None)
    need(prior is not None, 'buyerHistory')
    return adapter(op='review', **prior)


def _checked(view, city):
    """Validate both the upstream flow shown on screen and the issued annual accounts."""
    current = snapshot(view)
    revision = current['doc']['revision']
    contract = view['plantStudy']
    need(contract['model'] == MODEL and all(type(s['revision']) is int and s['revision'] == revision
         for s in (contract, view['tailStudy'], view['flowStudy'])), 'Stale buyer comparison')
    rows = replay_plant(current)
    days = current['doc']['parameters']['daysInYear']['value']
    gate = 'ABCDEF'.index(current['plant']['gate'])
    share = val(current['routing']['sites'][gate]['share']) / 100
    for day, row, tail, line, actual in zip(city, rows, view['tailStudy']['years'],
                                           view['flowStudy']['years'], contract['years'], strict=True):
        year = day['year']
        need(all(type(item['year']) is int and item['year'] == year
                 for item in (row, tail, line, actual)), 'Buyer comparison year')
        generation = Decimal(str(day['dailyGenerated'])) * days
        _compare(str(tail['generated']), generation, 'generated', year)
        _compare(str(line['feed']), generation * share, 'sorted', year)
        need(all(actual[k] == row[k] for k in ('sale', 'status', 'flags'))
             and actual['uncertain'] is row['uncertain'], 'Buyer comparison disposition')
        for key in (*PROCESS, *MARKET):
            value = actual[key]
            _compare('' if value is None else str(value), row[key], key, year)
            need(value is None or type(value) in (int, float), 'Buyer comparison quantity')
    return rows


def _amount(x):
    number = float(x)
    need(isfinite(number) and (x == 0 or number != 0), 'Buyer comparison numeric range')
    return number


def _annual(a, b, generated, sorted_feed):
    # Account only for the changed legs. Subtracting two rounded network totals
    # can erase a small credit. A blocked year may show flows but never a net saving.
    need(all(a[k] == b[k] for k in (*PROCESS, 'baseline', 'waterCost'))
         and b['sale'] == 'none' and b['revenue'] == b['sold'] == 0, 'Buyer comparison basis')
    lost = a['revenue'] - b['revenue']
    haul = b['haul'] - a['haul']
    fees = b['disposal'] - a['disposal']
    change = None
    if a['net'] is not None and b['net'] is not None:
        change = _amount(lost + haul + fees)

    def case(row):
        return {k: _amount(row[k]) if isinstance(row[k], Decimal) else row[k] for k in CASE}

    return dict(year=a['year'], generated=generated, sorted=sorted_feed, before=case(a), after=case(b),
                lostRevenue=_amount(lost), extraHaul=_amount(haul), extraDisposal=_amount(fees), change=change)


def impact(desk, q):
    """Read-only by default. Only post a ticket after both scenarios have passed replay."""
    fields(q, 'op id revision preview' if 'preview' in q else 'op id revision')
    preview = q.get('preview', False)
    need(q['op'] == 'buyer-impact' and type(preview) is bool, 'preview')
    key, revision = q['id'], q['revision']
    book = desk.current(key, revision)
    current = book['current']
    need('plant' in current, 'plant')
    raw = pack(book)
    history = read_history(raw)
    state = history['current']
    plant, doc = state['plant'], state['doc']
    active = plant['buyer'] is not None
    if active:
        before = current
        after = adapter(op='plant', **state, next=dict(plant, buyer=None))
        need(after['doc']['revision'] == revision + 1, 'revision')
    else:
        need(not preview, 'buyerWithdrawn')
        before, after = _prior(history), current
    buyer = before['plant']['buyer']
    need(buyer is not None and after['plant']['buyer'] is None and
         _basis(snapshot(before)) == _basis(snapshot(after)), 'Buyer comparison mismatch')

    with localcontext() as ctx:
        ctx.prec = 90
        city = replay_document(doc)['annual']
        base, alternative = _checked(before, city), _checked(after, city)
        years = [_annual(a, b, tail['generated'], line['feed'])
                 for a, b, tail, line in zip(base, alternative, before['tailStudy']['years'],
                                             before['flowStudy']['years'], strict=True)]
    synthetic = (any(state[k]['kind'] == 'synthetic' for k in ('plant', 'tail', 'flow', 'routing'))
                 or any(p['source'] == 'synthetic' for p in doc['parameters'].values()))
    result = dict(schema='buyer-impact/1', model=MODEL, id=key, title=doc['title'], revision=revision,
                  referenceRevision=before['doc']['revision'], priceYear=int(state['routing']['priceYear']),
                  designYear=doc['parameters']['designYear']['value'], gate=plant['gate'], receiver=plant['receiver'],
                  buyer=buyer['name'], storage=_amount(val(plant['storage'])),
                  capacity=_amount(val(buyer['capacity'])), price=_amount(val(buyer['price'])),
                  synthetic=synthetic, hasBuyer=active, undo=bool(book['past']), redo=bool(book['future']),
                  recovery=sha(raw), years=years)
    if preview:
        result['ticket'] = desk.stage(after, (key, revision))['ticket']
    return result
