"""Independent checks of the linked site on the approved teaching city."""
from base64 import b64encode, b64decode
from math import exp, expm1, fsum
from pathlib import Path
import sys

HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent/'profile'),str(HERE.parent/'study')]
from bounds import need, sha, encode, parse
from city_desk import CityDesk, pack, snapshot
from landfill_link import calculate, _controls, _defaults, _export, MODES, NUMERIC, SCHEMA
from network_audit import check
from tail_water_evidence import water_rows


def reference(r):
    left=500000-6000
    for i,y in enumerate(r['years']):
        check(y['year'],2031+i)
        mass=min(left/1.375,20371.25) if i<20 else 0
        left=max(0.,left-mass*1.375)
        check(y['placed'],mass)
        check(y['blocked'],(20371.25 if i<20 else 0)-mass)
        check(y['remaining'],left)
        check(y['capInstalled']+y['capReserved'],6000)
        check(y['activeArea']+y['closedArea']+y['unusedArea'],10000)
        check(y['liner'],10000-y['unusedArea'])
    need(len(r['years'])==30 and r['closed']==r['firstBlocked']==2048 and r['peak']==2049,'Cutoff or peak')
    a,b=r['years'][0],r['years'][1]
    for k,x in dict(rain=2000,runoff=500,evap=750,drainage=687.5,stored=62.5,collected=618.75,
                    treated=618.75,leakage=68.75,codIn=618.75,nh3nIn=49.5,recovered=495).items():
        check(a['water'][k],x)
    check(a['treatmentKwh'],1237.5)
    check(b['water']['initial'],62.5)
    check(b['gas']['legacy'],20371.25*100*.005*(-expm1(-.05))/expm1(.005))
    check(r['years'][4]['capAdded'],1500)
    check(r['years'][5]['closedArea'],2500)
    check(r['years'][18]['closedArea'],10000)
    check(r['years'][19]['gas']['legacy'],r['years'][18]['gas']['legacy']*exp(-.05))


def audit():
    d=CityDesk()
    def call(**q):
        return d.request(q,None)
    v=d.commit(dict(op='commit',ticket=call(op='plant-example')['ticket'],confirm=True))['view']
    tail=snapshot(v)['tail']
    info=call(op='network-context',id=v['doc']['id'],revision=1)
    key={k:info[k] for k in ('id','revision','basis','recovery')}
    original=pack(d.current(key['id'],1))
    net=call(op='network-run',**key,settings=info['teaching'],confirm=True)
    identity=dict(key,network=net['settings'],networkProof=net['proof'])
    base=call(op='site-context',**identity)['defaults']
    need(base==_defaults(tail,info),'Source inheritance')
    checks,rejected=[],[]
    years=months=0
    def run(name,**kw):
        nonlocal years,months
        s=dict(base,**kw)
        r=calculate(tail,info,net,s)
        need(r['schema']==SCHEMA and r['projectWritten'] is False and r['externalAcceptance']=='NOT_ASSERTED','Scope')
        prev=0
        water=float(s['initial'])
        for i,y in enumerate(r['years']):
            w,g=y['water'],y['gas']
            check(y['required'],y['placed']+y['extraBlocked']+y['upstreamBlocked'])
            check(y['occupied'],prev+y['wasteVolume']+y['dailyCover']+y['capAdded'])
            prev=y['occupied']
            check(y['occupied']+y['capReserved']+y['remaining'],500000)
            check(y['placed'],y['wasteVolume']*.8)
            check(y['dailyCover'],y['wasteVolume']*.1)
            check(w['initial'],water)
            water=w['stored']
            check(w['initial']+w['rain']+w['external'],water+w['evap']+w['runoff']+w['leakage']+
                  w['recovered']+w['concentrate']+w['bypass'])
            for p in ('cod','nh3n'):
                check(w[p+'In'],sum(w[p+x] for x in ('Bypass','Concentrate','Residual','Recovered')))
            if s['step']=='monthly':
                sub=r['months'][i*12:i*12+12]
                need([z['month'] for z in sub]==list(range(1,13)) and all(z['year']==y['year'] for z in sub),'Months')
                for key2 in ('collected','treated','rain','evap','external','codIn','nh3nBypass','bypass','capacity'):
                    check(w[key2],fsum(z[key2] for z in sub))
            check(g['generated'],g['oxidized']+g['fugitive']+g['slip']+g['destroyed'])
            check(g['worksheet'],g['legacy']*exp(float(s['k'])/10))
            check(g['generated'],g['legacy' if s['mode']==MODES[0] else 'worksheet'])
            for bus,limit in [('electric','grid'),('heat','heat')]:
                b=y[bus]
                check(b['delivered'],min(float(net['settings'][limit]),max(0,b['supply']-b['demand'])))
                check(b['supply']+b['imported'],b['demand']+b['delivered']+b['unused'])
            prior=net['years'][i]['electric'] if i<20 else dict(supply=0,demand=0)
            check(y['electric']['supply'],prior['supply']+g['netKwh'])
            check(y['electric']['demand'],prior['demand']+y['treatmentKwh'])
        years+=len(r['years'])
        months+=len(r['months'])
        checks.append(name)
        return r
    annual=run('annual')
    reference(annual)
    historical=run('one-surface',cells='1',capDepth='0',after='0')
    for h,y in zip(water_rows(tail['water'],info['years']),historical['years'],strict=True):
        if y['afterClosure']:
            break
        for k in h.keys() & y['water'].keys():
            check(y['water'][k],float(h[k]))
        check(y['treatmentKwh'],float(h['kwh']))
        check(y['placed'],net['years'][y['year']-2031]['placed'])
    seasonal=run('seasonal',step='monthly')
    need(len(seasonal['months'])==360 and seasonal['firstBypass'] is not None,'Seasonal load')
    check(seasonal['months'][12]['capacity'],1800*31/366)
    check(seasonal['months'][13]['capacity'],1800*29/366)
    storm=run('storm',step='monthly',rainWeights='1 '+'0 '*10+'0',evap='0',external='120')
    need(storm['years'][0]['water']['bypass']>0,'No pooling unused monthly capacity')
    dry=run('dry',rain='0',initial='90',step='monthly',evap='0')
    check(dry['months'][0]['stored'],81)
    check(dry['months'][240]['initial'],dry['months'][239]['stored'])
    shut=run('early',lastIntake='2031',mode=MODES[1])
    need(shut['closed']==2031 and shut['firstBlocked']==2032 and shut['peak']==2032,'Early closure')
    check(shut['years'][1]['gas']['generated'],annual['years'][1]['gas']['worksheet'])
    check(shut['years'][1]['closedArea'],2500)
    check(shut['years'][1]['unusedArea'],7500)
    check(shut['years'][1]['gas']['oxidized'],shut['years'][1]['gas']['generated']*.2)
    empty=run('no-space',area='50000',capDepth='10')
    need(empty['peak'] is None and not any(y['placed'] for y in empty['years']),'No space')
    need(run('zero-k',k='0')['peak'] is None,'Zero decay')
    bypass=run('no-treatment',days='0',capacity='0')
    check(bypass['years'][0]['water']['nh3nBypass'],49.5)
    stop=run('engine-off',generator='0')
    check(stop['years'][4]['gas']['netKwh'],0)
    check(stop['years'][4]['gas']['toFlare'],stop['years'][4]['gas']['collected'])
    check(run('no-collection',capture='0')['years'][6]['gas']['collected'],0)
    capped=run('calendar',collectFrom='2032',collectTo='2032',generator='1',cells='8')
    check(capped['years'][1]['gas']['grossKwh'],7884)
    check(capped['years'][2]['gas']['collected'],0)
    query=dict(identity,op='site-run',settings=base,confirm=True)
    need(call(**query)==annual,'API differs')
    def reject(label,fn):
        try:
            fn()
        except ValueError:
            rejected.append(label)
            return
        raise ValueError('Accepted '+label)
    for field,maximum in NUMERIC.items():
        for j,value in enumerate((True,'NaN',str(maximum+1),'-1')):
            reject(field+str(j),lambda:_controls(dict(base,**{field:value}),info,500000))
    for label,change in [('extra',dict(years=[])),('missing',dict(source='')),('date',dict(asOf='2031-02-29')),
             ('weights',dict(rainWeights='1 2')),('zero',dict(etWeights='0 '*11+'0')),('step',dict(step='day')),
             ('mode',dict(mode='left')),('cap',dict(area='500001',capDepth='1')),('calendar',dict(collectTo='2000')),
             ('int',dict(cells='1.5')),('early',dict(lastIntake='2030')),('empty',dict(cells='0'))]:
        reject(label,lambda:_controls(dict(base,**change),info,500000))
    for label,change in [('false',dict(confirm=False)),('numeric',dict(confirm=1)),('proof',dict(networkProof='')),
             ('stale',dict(revision=2)),('basis',dict(basis='')),('recovery',dict(recovery='')),
             ('network',dict(network=dict(net['settings'],thermal='1'))),('output',dict(placed=10))]:
        reject(label,lambda:call(**dict(query,**change)))
    export=dict(query,op='site-export',proof=annual['proof'],format='json')
    raw=b64decode(call(**export)['data'])
    need(raw==_export(annual,'json'),'JSON mismatch')
    reject('stale-export',lambda:call(**dict(export,settings=dict(base,rain='100'))))
    reject('no-months',lambda:_export(annual,'months'))
    def replay(raw):
        return call(op='site-replay',**identity,data=b64encode(raw).decode())
    need(replay(raw)==base,'Input replay')
    rec=parse(raw)
    rec.pop('checksum')
    for label,change in [('foreign',dict(networkBasis='0'*64)),('answers',dict(years=[])),
                         ('invalid',dict(settings=dict(base,cells='0')))]:
        obj=dict(rec,**change)
        reject(label,lambda:replay(encode(dict(obj,checksum=sha(obj)))))
    for label,blob in [('truncated',raw[:-1]),('duplicate',b'{"schema":"x",'+raw[1:]),
                       ('tampered',raw.replace(b'800',b'801')),('large',b' '*24577)]:
        reject(label,lambda:replay(blob))
    need(original==pack(d.current(key['id'],1)),'Mutation')
    return dict(checks=checks,rejected=rejected,years=years,months=months,firstBlocked=2048,projectWritten=False)


if __name__=='__main__':
    print(encode(audit()).decode())
