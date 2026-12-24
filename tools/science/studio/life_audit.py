"""Small analytic examples and a reassembled physical ledger. No external data."""
from base64 import b64encode
from math import fsum
from pathlib import Path
import sys

HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent/'profile'),str(HERE.parent/'study')]
from bounds import encode, sha, need, near
from city_desk import CityDesk, pack, snapshot
from landfill_link import _defaults, calculate as landfill
from life_cycle import calculate, assumptions, export, controls, EXAMPLE, basis, SCHEMA


def example():
    desk=CityDesk()
    def call(**q):
        return desk.request(q,None)
    v=desk.commit(dict(op='commit',ticket=call(op='plant-example')['ticket'],confirm=True))['view']
    info=call(op='network-context',id=v['doc']['id'],revision=1)
    key={k:info[k] for k in ('id','revision','basis','recovery')}
    net=call(op='network-run',**key,settings=info['teaching'],confirm=True)
    tail=snapshot(v)['tail']
    site=landfill(tail,info,net,_defaults(tail,info))
    ident=dict(key,network=net['settings'],networkProof=net['proof'],site=site['settings'],siteProof=site['proof'])
    return desk,v,ident,net,site


def reference(r,net,site):
    """Independently sum each physical inventory over its own horizon."""
    city=net['years']
    land=site['years']
    near(r['feedTonnes'],36500*20,'generated')
    near(r['openTonnes'],sum(x['openMass'] for x in city)+sum(x['extraBlocked'] for x in land),'open')
    gas=sum(x['gas']['generated']-x['gas']['destroyed']-x['gas']['oxidized'] for x in land)
    gas+=sum(x['ad']['slip']+x['ad']['fugitive'] for x in city)
    direct=gas*20+20*2250*4
    water=20*225*.3
    area=10000*3
    soil=(6000+494000/11)*8
    lime=20*75*100
    power=heat=exported=delivered=fixed=0
    for x in land:
        p=x['electric']
        price=.5 if x['year']<2041 else .2
        delta=p['demand']-p['supply']
        power+=max(delta,0)*price
        exported+=min(max(-delta,0),1500000)*price
        fixed+=max(delta,-1500000)*.5
        heat+=max(x['heat']['demand']-x['heat']['supply'],0)*.1
        delivered+=min(max(x['heat']['supply']-x['heat']['demand'],0),1000000)*.1
    products=20*(6570*120+1181.25*15)
    gross=direct+water+area+soil+lime+power+heat
    credit=products+exported+delivered
    summary=r['summary']
    near(summary['knownGross'],gross,'gross')
    near(summary['knownCredit'],credit,'credit')
    near(summary['net'],gross-credit,'net')
    near(summary['fixedNet'],gross-power+fixed-products-delivered,'fixed')
    near(summary['intensity'],(gross-credit)/730000,'functional unit')
    near(r['years'][0]['knownGross'],15368.383616816318*20+2250*4+75*100+2500*3+2546.40625*8+225*.3,'year 1')
    near(r['years'][0]['knownCredit'],1500000*.5+1000000*.1+6570*120+1181.25*15,'delivered products')
    for dim in ('process','flow'):
        near(summary['net'],fsum(v['net'] for v in r['groups'][dim].values()),dim)
    near(summary['net'],fsum(v['net'] for v in r['years']),'all years')


def audit():
    d,v,q,net,site=example()
    original=pack(d.current(q['id'],1))
    def call(**row):
        return d.request(row,None)
    ctx=call(op='impact-context',**q)
    base=dict(ctx['example'],allocation='substitute')
    need(base==dict(assumptions(2031,2060,True),allocation='substitute'),'teaching basis')
    cases,rejected=[],[]
    def go(name,**changes):
        out=calculate(net,site,dict(base,**changes))
        need(out['projectWritten'] is False and out['externalAcceptance']=='NOT_ASSERTED' and
             out['siteBasis']==basis(site) and out['schema']==SCHEMA,'scope')
        cases.append(name)
        return out
    r=go('whole')
    reference(r,net,site)
    full=r['summary']
    kg=go('kilogram',unit='kg')['summary']
    near(kg['intensity']*1000,full['intensity'],'kg')
    locked=go('cutoff',allocation='cutoff')['summary']
    near(locked['net'],full['knownGross'],'cutoff')
    near(go('half',share='50')['summary']['net'],full['knownGross']-.5*full['knownCredit'],'half')
    near(go('none',share='0')['summary']['net'],locked['net'],'no substitution')
    direct=go('direct',allocation='cutoff',boundary='direct')['summary']
    near(direct['net'],r['groups']['flow']['adGas']['net']+r['groups']['flow']['siteGas']['net']+180000,'direct')
    def vary(name,**values):
        return go(name,factors=dict(EXAMPLE,**values))
    gap=vary('missing',methane='')
    need(gap['summary']['net'] is None and gap['summary']['intensity'] is None and gap['summary']['missing']==['methane'],'active gap')
    z=vary('zero',methane='0')
    near(z['summary']['net'],full['net']-direct['net']+180000,'explicit zero')
    near(vary('inactive',fossil='')['summary']['net'],full['net'],'inactive')
    future=vary('missing-later',later='')
    need(future['summary']['net'] is None and future['summary']['fixedNet']==full['fixedNet'] and
         future['years'][9]['net'] is not None and future['years'][10]['net'] is None,'dated gap')
    near(vary('fixed',later='0.5')['summary']['delta'],0,'same')
    off=go('excluded',boundary='direct',allocation='cutoff',factors=dict(EXAMPLE,later='',recovered=''))
    near(off['summary']['net'],direct['net'],'outside')
    need(all(y['generated']==0 for y in r['years'][20:]) and
         all(next(l for l in y['lines'] if l['flow']=='siteGas')['amount']>0 for y in r['years'][20:]),'aftercare')
    def refuse(name,fn):
        try:fn()
        except (ValueError,TypeError):rejected.append(name);return
        raise AssertionError('Accepted '+name)
    for key in EXAMPLE:
        for i,bad in enumerate(('-0.1','NaN',1,'0.1234567','1000001')):
            refuse(key+str(i),lambda:controls(dict(base,factors=dict(EXAMPLE,**{key:bad})),2031,2060))
    for name,change in [('boundary',dict(boundary='all')),('double',dict(boundary='direct')),('unit',dict(unit='tCO2')),
        ('date',dict(asOf='2025-02-29')),('empty',dict(region=' ')),('newline',dict(source='a\nb')),
        ('early',dict(switch='2030')),('late',dict(switch='2061')),('share',dict(share='101')),
        ('extra',dict(credit=1)),('factor',dict(factors=dict(EXAMPLE,duplicate='2'))),
        ('missing-key',dict(factors={})),('type',dict(provenance='measured'))]:
        refuse(name,lambda:controls(dict(base,**change),2031,2060))
    request=dict(q,op='impact-run',confirm=True,settings=base)
    for name,x in [('consent',dict(confirm=1)),('revision',dict(revision=3)),('basis',dict(basis='wrong')),
                   ('recovery',dict(recovery='wrong')),('network',dict(networkProof='wrong')),('site',dict(siteProof='wrong')),
                   ('output',dict(net=3)),('stale-export',dict(op='impact-export',format='csv',proof='wrong'))]:
        refuse(name,lambda:call(**dict(request,**x)))
    def reload(raw):
        return call(**q,op='impact-restore',data=b64encode(raw).decode())
    def sealed(**kw):
        data=dict(dict(schema=SCHEMA,siteBasis=basis(site),settings=base),**kw)
        return encode(dict(data,checksum=sha(data)))
    for name,bad in [('foreign',sealed(siteBasis='different')),('answer',sealed(total=1)),
        ('truncated',b'{'),('duplicate',b'{"x":1,"x":2}'),('oversize',b' '*24577),
        ('edited',sealed().replace(b'0.2',b'0.4')),('version',sealed(schema='old'))]:
        refuse(name,lambda:reload(bad))
    need(reload(export(r,'json'))==base and pack(d.current(q['id'],1))==original,'project identity')
    return dict(checks=cases,rejected=rejected,years=30,flows=23,entries=690,projectWritten=False)


if __name__=='__main__':
    print(encode(audit()).decode())
