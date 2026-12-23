"""Rebuild a selected outlet decision on its approved project before issuing a private brief."""
from fractions import Fraction as F
from hashlib import sha256

from bounds import fields, need, encode
from reservation_regret import analyze as compare, MARKETS
from secondary_outlet import _evaluate
from split_service import _amount
from brief_html import render


def analyze(desk, q):
    fields(q, 'op id revision basis recovery settings focus outlet freight ranges review offer term choice lang consent')
    need(q['op']=='outlet-brief' and q['consent'] is True and q['lang'] in ('tr','en','de'), 'report')
    current = {k:v for k,v in q.items() if k not in ('op','choice','term','lang','consent')}
    record = calculate_record(desk, current, q['term'], q['choice'], q['lang'])
    raw = encode(record)
    need(0<len(raw)<=1048576,'report')
    stamp = sha256(raw).hexdigest()
    html = render(record,stamp)
    need(0<len(html.encode())<=1048576,'report')
    return dict(record=raw.decode(),sha256=stamp,html=html,htmlSha256=sha256(html.encode()).hexdigest())


def calculate_record(desk, current, term, choice, lang):
    """Calculate without rendering, authorizing exports, or changing project state."""
    q = dict(current, term=term)
    fields(choice, 'contract share tariff start')
    kind, share, tariff, start = (choice[k] for k in ('contract','share','tariff','start'))
    timed = kind in ('annual','upfront')
    need((timed or kind in ('current','full')) and type(share) is int and share in (0,25,50,75,100)
         and tariff in ('delivered','split') and (type(start) is int if timed else start is None), 'plan')
    study = compare(desk,dict(q,op='outlet-regret'))
    selected = next((p for p in study['rows'] if (p['contract'],p['share'],p['tariff'])==(kind,share,tariff)),None)
    need(selected is not None and (not timed or start in selected['starts']), 'plan')
    first, last = study['firstYear'], study['endYear']
    begin = start if timed else first if kind=='full' else None
    end = start+study['length']-1 if timed else last if kind=='full' else None
    # Replay the physical dispatch with the larger outlet. An eligible plan must also fit
    # the actual limit in every uncovered year. Only the transferred tonnes are repriced.
    outlet, freight, term = q['outlet'], q['freight'], q['term']
    inputs = study['inputs']
    flows = {}
    _, terms, traces = _evaluate(desk,dict(inputs,focus=share,outlet=dict(outlet,capacity=q['review']['capacity'])),
                                 with_traces=True,annual=flows)
    capital, trace = traces[share]
    primary = F(q['settings'][outlet['stream']+'Limit'])
    unit = F(outlet['price']) if tariff=='delivered' else F(freight['gate'])+F(freight['rate'])*F(freight['km'])
    upfront = F(term['upfront']) if kind=='upfront' else F(0)
    annual = F(q['offer']['annual']) if kind=='full' else F(term['annual']) if kind=='annual' else F(0)
    power = F(terms['power'])
    totals = dict.fromkeys(MARKETS,F(capital)+upfront)
    years = []
    fees = upfront
    for n, ((year, sent, cash),(stamp, mass)) in enumerate(zip(trace,flows[share],strict=True),1):
        covered = begin is not None and begin<=year<=end
        limit = F((q['review'] if covered else outlet)['capacity'])
        wet, generated = F(sent), F(mass)
        need(first+n-1==year==stamp and 0<=wet<=limit and generated==min(primary,generated)+wet, 'conflict')
        payment = annual if covered else F(0)
        factor = (1+F(terms['rate'])/100)**-n
        fees += payment*factor
        change = wet*(unit-F(terms['digestate']))
        amounts = {key:F(cash[key])+change+payment for key in MARKETS}
        for mode in MARKETS:
            totals[mode] += amounts[mode]*factor
        years.append(dict(year=year,covered=covered,generated=_amount(generated),primary=_amount(generated-wet),
            secondary=_amount(wet),limit=_amount(limit),headroom=_amount(limit-wet),charge=_amount(wet*unit),
            annual=_amount(payment),factor=_amount(factor),feePV=_amount(payment*factor),
            net={k:_amount(v) for k,v in amounts.items()},pv={k:_amount(v*factor) for k,v in amounts.items()}))
    need(len(years)==last-first+1 and _amount(fees)==selected['fee'] and
         {k:_amount(v) for k,v in totals.items()}==selected['cost'], 'reprice')
    return dict(schema='oe-outlet-brief/1',lang=lang,inputs=inputs,term=term.copy(),choice=choice.copy(),
        firstYear=first,endYear=last,begin=begin,end=end,criterion=study['criterion'],timing=study['timing'],
        primaryLimit=_amount(primary),unitPrice=_amount(unit),capital=_amount(capital),upfront=_amount(upfront),
        exportPrice=dict(base=_amount(power),stress=_amount(power*(1-F(terms['stress'])/100))),
        years=years,selected=selected,winners=[p for p in study['rows'] if p['winner']],
        evaluated=study['evaluated'],minima=study['minima'],minimum=study['minimum'],
        withReservation=study['withReservation'],withoutReservation=study['withoutReservation'],
        projectWritten=False,externalAcceptance='NOT_ASSERTED')
