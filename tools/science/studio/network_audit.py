"""Exercise the network with an independent annual inventory and hostile input shapes."""
from base64 import b64encode
from copy import deepcopy
from math import isclose
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent/'profile'),str(HERE.parent/'study')]
from bounds import need, encode, sha
from city_desk import CityDesk, adapter, pack, snapshot
from network_dispatch import LIMITS, SCHEMA


def check(x,y):
    need(type(x) in (int,float) and isclose(x,y,abs_tol=1e-7,rel_tol=1e-10), f'Network {x} vs {y}')


def reference(years):
    # 36500 t, line A receives half. Pick 80% of fibre and 10% of organics
    # from 14600 t. One mill accepts 6570 t in the same purity ratio.
    fibre = 10950-6570*48/52
    wet_a = fibre*3000/7180
    wet_b = 3000-wet_a
    dry_a,dry_b = wet_a*.8,wet_b*.5
    dry = dry_a+dry_b
    kwh = (20*dry-2.442*(3000-dry))*1000/3.6
    bottom = .8*(dry_a*.175+dry_b*.075)
    space = 500000.
    need(len(years)==20,'Missing year')
    for i,y in enumerate(years):
        w,a,m = y['thermal'],y['ad'],y['material']
        check(y['year'],2031+i)
        check(y['generated'],36500)
        check(m['diverted'],2250)
        check(m['compost'],2250)
        check(a['volume'],1000)
        check(a['methane'],132258.03456812658)
        check(m['product'],1181.25)
        check(w['eligible'],7180)
        check(w['streams'][0]['processed'],wet_a)
        check(w['streams'][1]['processed'],wet_b)
        check(w['bottom'],bottom)
        check(w['lime'],75)
        check(w['feedKwh'],kwh)
        check(w['electric'],kwh*.24)
        check(w['heat'],kwh*.16)
        check(w['unused'],kwh*.60)
        check(w['biogenic'],(dry_a*.4+dry_b*.45)*44.01/12.01)
        check(w['air']+3075,w['stack']+w['bottom']+w['apc']+w['dust'])
        check(y['sorting'],14600*8)
        check(y['electric']['delivered'],1500000)
        check(y['heat']['delivered'],1000000)
        check(y['required'],20371.25)
        check(y['placed'],min(space/1.375,20371.25))
        space = max(0.,space-20371.25*1.375)
        check(y['remaining'],space)
        check(y['openMass'],a['sideMass']+20371.25-y['placed'])
        check(y['incoming'],36500+225+75+w['air'])
        check(y['outgoing'],y['incoming'])


def audit():
    d=CityDesk()
    def call(**q):
        return d.request(q,None)
    def accept(staged):
        v=d.commit(dict(op='commit',ticket=staged['ticket'],confirm=True))['view']
        info=call(op='network-context',id=v['doc']['id'],revision=v['doc']['revision'])
        return v,{k:info[k] for k in ('id','revision','basis','recovery')},info['teaching']
    v,key,s=accept(call(op='plant-example'))
    original=pack(d.current(key['id'],1))
    checks,rejected=[],[]
    tested=[]
    query=dict(op='network-run',**key,confirm=True,settings=s)
    def run(label,identity=key,ad=None,**kw):
        r=call(**dict(query,**identity,settings=dict(s,ad=dict(s['ad'],**(ad or {})),**kw)))
        need(r['schema']==SCHEMA and r['projectWritten'] is False and
             r['kind']=='SYNTHETIC_SCREENING' and len(r['years'])==20,'Scope')
        last=0
        for y in r['years']:
            m,w,a=y['material'],y['thermal'],y['ad']
            check(y['error'],0)
            check(y['placed']+y['blocked'],y['required'])
            check(m['opening'],last)
            last=m['closing']
            check(m['product']+m['opening'],m['closing']+m['sold']+m['overflow'])
            check(m['accepted'],m['compost']+a['wet'])
            check(y['before'],w['processed']+y['required'])
            check(w['bottom']+w['apc'],w['bottomSent']+w['bottomOpen']+w['apcSent']+w['apcOpen'])
            check(w['processed'],sum(part['processed'] for part in w['streams']))
            check(y['openMass'],y['blocked']+m['cakeOpen']+m['liquidOpen']+w['bottomOpen']+
                  w['apcOpen']+y['sideOpen']+m['unresolved'])
            for k in ['electric','heat']:
                b=y[k]
                check(b['supply']+b['imported'],b['delivered']+b['unused']+b['demand'])
                check(b['imported']*b['delivered'],0)
        tested.append(len(r['years']))
        checks.append(label)
        return r
    def refuse(label,**changes):
        try:
            call(**dict(query,**changes))
        except ValueError:
            rejected.append(label)
            return
        raise ValueError('Accepted '+label)
    base=run('city')
    reference(base['years'])
    need(base['firstBlocked']==2048 and base['firstOpen']==2031,'First refusal')
    year=run('off',ad={'share':'0'},thermal='0')['years'][0]
    check(year['required'],23565)
    check(year['electric']['imported'],year['material']['blower']+116800)
    need(year['thermal']['wetLhv'] is None,'Inactive heating value')
    y=run('reactor',ad={'reactor':'500'})['years'][0]
    check(y['material']['diverted'],1125)
    check(y['material']['compost'],3375)
    y=run('capacity',ad={'capacity':'5'})['years'][0]
    check(y['material']['spill'],750)
    y=run('closed',ad={'cakeLimit':'0','liquidLimit':'0'},grid='0',heat='0',ashLimit='0')['years'][0]
    check(y['openMass'],y['ad']['digestate']+y['ad']['sideMass']+y['thermal']['bottom']+y['thermal']['apc'])
    check(y['electric']['delivered']+y['heat']['delivered'],0)
    y=run('shared-ash',ashLimit='70',sideLimit='2')['years'][0]
    w=y['thermal']
    check(w['bottomSent']+w['apcSent'],70)
    check(w['bottomSent']/w['bottom'],w['apcSent']/w['apc'])
    check(y['sideOpen'],0)
    feeds=deepcopy(s['feeds'])
    feeds[0].update(fraction='0')
    feeds[1].update(fossil='20',chlorine='0.1',fraction='50')
    y=run('partial',feeds=feeds)['years'][0]
    w=y['thermal']
    check(w['processed'],(7180-10950+6570*48/52)/2)
    check(w['fossil']*4,w['biogenic'])
    y=run('no-bypass',thermal='25',sideLimit='5',ashLimit='1000')['years'][0]
    check(y['thermal']['processed'],7180)
    check(y['openMass'],0)
    check(y['thermal']['bypass'],0)
    y=run('recycle',ad={'share':'0'},thermal='25')['years'][1]
    check(y['material']['overflow'],162.5)
    check(y['thermal']['eligible'],7180)
    def other(name,**kw):
        state=deepcopy(snapshot(v))
        state['doc']['id']=name
        for part,params in kw.items():
            state[part].update(params)
        return accept(d.stage(adapter(op='review',**state)))[1]
    tight=other('tight',routing=dict(capacity='10'),tail=dict(space='6000'))
    years=run('shared-disposal',tight)['years']
    check(years[0]['placed'],3650)
    check(years[1]['placed'],6000/1.375-3650)
    check(years[2]['placed'],0)
    check(years[1]['gateOpen'],20371.25-3650)
    foreign=other('unresolved',tail=dict(fallback='unresolved',spill='unresolved'))
    y=run('excluded',foreign)['years'][0]
    check(y['thermal']['processed'],0)
    check(y['material']['unresolved'],7180)
    late=other('early-close',tail=dict(end='2048'))
    yy=run('calendar',late)['years']
    check(yy[-1]['ad']['wet'],0)
    check(yy[-1]['thermal']['eligible'],11680)
    check(yy[-1]['thermal']['processed'],3000)
    reopened=accept(call(op='restore-copy',data=b64encode(original).decode()))[1]
    need(reopened['id']!=key['id'] and run('reopen',reopened)['proof']==base['proof'],'Replay identity')
    export=dict(op='network-export',proof=base['proof'],format='json')
    data=call(**dict(query,**export))['data']
    replay=dict(op='network-replay',data=data)
    need(call(**key,**replay)==s,'File restore')
    checks.append('file')
    for label,change in [('wrong-id',dict(id='missing')),('revision-bool',dict(revision=True)),
                         ('stale',dict(revision=2)),('basis',dict(basis='0'*64)),('recovery',dict(recovery='0'*64)),
                         ('false',dict(confirm=False)),('numeric',dict(confirm=1)),('injected',dict(results=[])),
                         ('old-proof',dict(export,proof='0'*64)),('format',dict(export,format='pdf')),
                         ('changed',dict(export,settings=dict(s,heat='125')))]:
        refuse(label,**change)
    for label,change in [('date',dict(asOf='2031-02-29')),('empty',dict(source=' ')),('control',dict(source='X\n')),
                         ('extra',dict(prices=[])),('duplicate',dict(feeds=[s['feeds'][0]]*2)),
                         ('missing',dict(feeds=[])),('reversed',dict(feeds=s['feeds'][::-1])),
                         ('moisture',dict(minimum='30')),('reagent',dict(lime='0'))]:
        refuse(label,settings=dict(s,**change))
    for k,bad in [('index',True),('fraction','101'),('chlorine','18'),('chlorine','NaN'),('fossil',True),('lhv','151')]:
        refuse(k+'-'+str(bad),settings=dict(s,feeds=[dict(s['feeds'][0],**{k:bad}),s['feeds'][1]]))
    for k,limit in LIMITS.items():
        for i,bad in enumerate([None,False,'','-1','0.0000001','1e2',str(limit+1)]):
            refuse(k+str(i),settings=dict(s,**{k:bad}))
    for label,raw in [('broken','?'),('partial',data[:-4]),('oversize','A'*32800),
                      ('unsafe',b64encode(b'{"a":2,"a":9}').decode())]:
        try:
            call(**key,**dict(replay,data=raw))
        except ValueError as exc:
            need(str(exc)=='networkFile','File rejection')
            rejected.append(label)
        else:
            raise ValueError(label)
    forged=dict(schema=SCHEMA,basis=key['basis'],settings=s,years=base['years'][:1])
    for label,ident,raw in [('different',foreign,data),('result',key,b64encode(encode(dict(forged,checksum=sha(forged)))).decode())]:
        try:
            call(**ident,**dict(replay,data=raw))
        except ValueError:
            rejected.append(label)
        else:
            raise ValueError(label)
    need(original==pack(d.current(key['id'],1)) and not d.pending,'Project changed')
    return dict(checks=checks,rejected=rejected,years=sum(tested),firstBlocked=2048,projectWritten=False)


if __name__=='__main__':
    print(encode(audit()).decode())
