"""Check every line from physical flows without reading a calculated invoice."""
import argparse
from copy import deepcopy
from fractions import Fraction as F
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path

from investment_audit import PRESET, check, verify
from outlet_needs_audit import OFFER, FREIGHT, REVIEW
from quote_ranges_audit import RANGES
from reservation_audit import OFFER_FEE
from term_audit import TERM, invalid_terms
from bounds import encode, need
import ledger_audit
from city_desk import CityDesk, adapter, pack, snapshot


class Offline(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tables = []
        self.text = []

    def handle_starttag(self,tag,attrs):
        need(tag in 'html head meta title style body main section header span h1 h2 h3 p div strong table thead tbody tr td th ul li b small code br'.split(),'Active tag')
        need(not any(k.startswith('on') or k in ('href','src','action','style') for k,v in attrs),'Active attribute')
        if tag=='table':
            self.tables.append(dict(attrs)['id'])

    def handle_data(self,data):
        self.text.append(data)


def audit_row(d,q,control):
    p = d['selected']
    kind, share, name, start = (q['choice'][k] for k in ('contract','share','tariff','start'))
    need(d['choice']==q['choice'] and d['lang']==q['lang'] and d['term']==q['term']
         and d['inputs']=={k:v for k,v in q.items() if k not in ('op','choice','term','lang','consent')}
         and d['projectWritten'] is False and d['externalAcceptance']=='NOT_ASSERTED'
         and d['schema']=='oe-outlet-brief/1' and d['criterion']=='MINIMAX_REGRET_REAL_EUR','Brief scope')
    need((kind,share,name)==(p['contract'],p['share'],p['tariff']) and
         (start in p['starts'] if start else not p['starts']),'Different selection')
    terms = {k:F(v) for k,v in q['settings'].items()}
    plan = next(x for x in control['plans'] if x['share']==share)
    stream = q['outlet']['stream']
    freight = q['freight']
    price = F(q['outlet']['price']) if name=='delivered' else F(freight['gate'])+F(freight['rate'])*F(freight['km'])
    first, last = control['firstYear'], control['endYear']
    begin, end = (first,last) if kind=='full' else (None,None) if kind=='current' else (
        start,start+int(q['term']['end'])-int(q['term']['start']))
    need((d['firstYear'],d['endYear'],d['begin'],d['end'])==(first,last,begin,end),'Period')
    cap = terms[stream+'Limit']
    initial = F(q['term']['upfront']) if kind=='upfront' else 0
    capital = F(str(plan['volume']))*terms['capital']
    check(d,capital=capital,upfront=initial,primaryLimit=cap,unitPrice=price)
    check(d['exportPrice'],base=terms['power'],stress=terms['power']*(100-terms['stress'])/100)
    totals = dict.fromkeys(('base','stress'),initial+capital)
    fees = initial
    for row,y in zip(d['years'],plan['years'],strict=True):
        def amount(k):
            return F(str(y[k]))
        year = y['year']
        covered = kind!='current' and begin<=year<=end
        limit = F(q['review' if covered else 'outlet']['capacity'])
        sent = max(0,amount(stream)-cap)
        need(sent<=limit and row['year']==year and row['covered'] is covered,'Capacity')
        annual = (F(q['offer']['annual']) if kind=='full' else
                  F(q['term']['annual']) if kind=='annual' and covered else 0)
        factor = (100/(100+terms['rate']))**(year-first+1)
        fees += annual*factor
        check(row,generated=amount(stream),primary=amount(stream)-sent,secondary=sent,limit=limit,
              headroom=limit-sent,charge=sent*price,annual=annual,feePV=annual*factor,factor=factor)
        burden = (amount('cake')+amount('liquid')-sent)*terms['digestate'] + sent*price + annual
        burden += amount('diverted')*terms['adCost'] + amount('compost')*terms['compostCost']
        burden += amount('common')*terms['disposal'] - amount('sold')*terms['sale']
        if plan['volume']:
            burden += terms['fixed']
        power = amount('netElectric')*terms['power']
        base = burden-power
        actual = dict(base=base,stress=base+max(0,power)*terms['stress']/100)
        check(row['net'],**actual)
        check(row['pv'],**{k:v*factor for k,v in actual.items()})
        for k,v in actual.items():
            totals[k] += v*factor
    check(p,fee=fees)
    check(p['cost'],**totals)
    need(p['winner']==(p in d['winners']) and all(w['winner'] and w['worst']==d['minimum'] for w in d['winners']),'Ties')


def audit():
    desk = CityDesk()
    def approve(preview):
        view = desk.commit(dict(op='commit',ticket=preview['ticket'],confirm=True))['view']
        key = dict(id=view['doc']['id'],revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context',**key),None)
        return dict(key,basis=context['basis'],recovery=context['recovery'])
    project = approve(desk.request(dict(op='plant-example'),None))
    growing = deepcopy(snapshot(desk.books[project['id']]['current']))
    growing['doc']['id'] = 'brief-growth'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    other = approve(desk.stage(adapter(op='review',**growing)))
    def books():
        return {key:pack(book) for key,book in desk.books.items()}
    original = books()
    checks, controls, replayed = [], {}, []
    request = dict(op='outlet-brief',**project,focus=25,settings=dict(PRESET,cakeLimit='400'),
                   outlet=OFFER,freight=FREIGHT,ranges=RANGES,review=REVIEW,offer=OFFER_FEE,term=TERM)
    def choice(contract='full',share=25,tariff='split',start=None):
        return dict(contract=contract,share=share,tariff=tariff,start=start)
    request.update(consent=True,lang='tr',choice=choice())
    def run(name,selected,*,lang='tr',term=TERM,stream='cake',primary='400',capacity='50',proposed='71.878827',
            growth=False,source=OFFER['source'],**changes):
        settings=dict(PRESET,**changes)
        settings[stream+'Limit']=primary
        q=dict(request,**(other if growth else project),settings=settings,lang=lang,choice=selected,term=term,
            outlet=dict(OFFER,stream=stream,source=source,capacity=capacity),review=dict(REVIEW,capacity=proposed))
        base=dict(op='investment',id=q['id'],revision=q['revision'],basis=q['basis'],
                  settings=dict(settings,**{stream+'Limit':'1000000000'}))
        key=encode(base)
        if key not in controls:
            control=desk.request(base,None)
            verify(control,base['settings'],growth)
            controls[key]=control
        reply=desk.request(deepcopy(q),None)
        html=reply['html']
        doc=json.loads(reply['record'])
        need(encode(doc)==reply['record'].encode() and sha256(encode(doc)).hexdigest()==reply['sha256']
            and reply['sha256'] in html and sha256(html.encode()).hexdigest()==reply['htmlSha256'],'File binding')
        parser=Offline()
        parser.feed(html)
        text=''.join(parser.text)
        need(html.startswith('<!doctype html><html lang="'+lang+'">') and "default-src 'none'" in html
             and '@page{size:A4' in html and parser.tables==['prices','capacity','cash']
             and all(s in text for s in [q['id'],q['basis'],source,term['date'],term['source'],q['offer']['date']]),'Rendering')
        audit_row(doc,q,controls[key])
        replayed.append(ledger_audit.match(desk,doc))
        need(books()==original and not desk.pending,'Mutation')
        checks.append(name)
        return doc
    full=run('full-split-alternative',choice())
    need(not full['selected']['winner'] and len(full['winners'])==2,'Wrong selection')
    run('full-delivered',choice(tariff='delivered'),stress='100')
    run('current-winner',choice('current',0,'delivered'),lang='en')
    run('current-with-flow',choice('current',25),capacity='74',proposed='80')
    run('idle-annual-years',choice('annual',0,'delivered',2035),lang='de')
    run('start-prepayment',choice('upfront',0,'split',2031))
    run('last-prepayment',choice('upfront',0,'split',2035))
    run('deferred-prepayment',choice('upfront',0,'split',2033))
    run('zero-rate-middle',choice('annual',0,'split',2033),rate='0')
    run('high-rate-last',choice('annual',0,'split',2035),rate='100')
    run('one-year',choice('upfront',25,'split',2031),term=dict(TERM,start='2031',end='2031'),horizon='1')
    run('whole-annual',choice('annual',25,'split',2031),term=dict(TERM,start='2031',end='2040'))
    run('liquid',choice('full',25),stream='liquid',primary='550',proposed='600')
    free=run('six-ties',choice('annual',0,'split',2031),term=dict(TERM,start='2031',end='2040',annual='0',upfront='0'))
    need(len(free['winners'])==6,'Missing zero-fee ties')
    for row in free['winners']:
        need(row['binding']==['base'] and row['share']==0,'Wrong free contract comparison')
        check(row,fee=0,worst=F('4516369.887562654')-F('4465208.824368331'))
    run('equivalent-starts',choice('annual',0,'split',2032),term=dict(TERM,annual='0'))
    run('escaped-provenance',choice(),source='<img src=x onerror="123"> & </style><script>bad()</script>')
    run('large-fees',choice('upfront',0,'delivered',2034),term=dict(TERM,upfront='1000000000000'))
    growth=run('growing-city-closure',choice('annual',25,'split',2034),primary='300',capacity='66',proposed='88',
             term=dict(TERM,start='2034',end='2036',annual='3500'),growth=True,power='0.60')
    need(growth['selected']['winner'] and growth['selected']['starts']==[2034],'Missing growing city winner')
    invalid=[dict(q,op='outlet-brief') if 'op' in q else q for q in invalid_terms(request,other)]
    invalid.extend({k:v for k,v in request.items() if k!=omit} for omit in ('choice','lang','consent'))
    for key,values in [('lang',[None,'EN','fr',0,[]]),('consent',[None,False,1,'true',{}]),
                       ('choice',[{},None,True,[],dict(choice(),winner=True),choice('other'),choice(share=True),
                          choice(share=25.0),choice(share=100),choice(share='25'),choice(tariff='best'),
                          choice(start=2031),choice('current',25),choice('current',0,start=2032),
                          choice('annual',25,start=2035),choice('annual',0,start=2031),choice('upfront',0,start=2036),
                          choice('upfront',0,start=True),choice('annual',0,start=2035.0),choice('annual',0)]),
                       ('selected',[{}]),('html',['html']),('years',[[]]),('minimum',[0]),('winners',[[]])]:
        invalid.extend(dict(request,**{key:x}) for x in values)
    invalid.append(dict(request,settings=dict(request['settings'],horizon='20')))
    for i,q in enumerate(invalid):
        try:
            desk.request(deepcopy(q),None)
        except ValueError:
            need(books()==original and not desk.pending,'Refusal changed city')
        else:
            raise ValueError('Invalid brief accepted '+str(i))
    ledger = dict(verifiedYears=replayed, changedLeaves=ledger_audit.mutations(full),
                  refusals=ledger_audit.reject(desk,full))
    need(books()==original and not desk.pending,'Ledger check changed city')
    return dict(ledger=ledger,schemaVersion=1,status='PASS',scope='BRIEF_AUDIT',checks=checks,cases=len(checks),
        refused=len(invalid),example={k:v for k,v in full.items() if k!='inputs'},growth=growth['selected'],
        free=free['winners'],projectWritten=False,externalAcceptance='NOT_ASSERTED')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    result=audit()
    with parser.parse_args().out.open('xb') as file:
        file.write(encode(result)+b'\n')
    print('BRIEF PASS',result['cases'],result['refused'])
    ledger = result['ledger']
    print('LEDGER PASS',len(ledger['verifiedYears']),sum(ledger['verifiedYears']),
          ledger['changedLeaves'],len(ledger['refusals']))
