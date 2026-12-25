"""Recompute the teaching case from dimensions, conservation and a separate rate sheet."""
from base64 import b64encode
from bridge import digest
from math import ceil, fsum

from bounds import need, near
from city_desk import pack
from folio import calculate, context, geometry, rebuild, validate, review
from folio_export import annual, drawing, document, export, unpack
from regional_audit import parents as regional_parents
import regional


def parents():
    desk,v,q,inv=regional_parents()
    r=regional.calculate(inv,regional.example(inv))
    ident=dict(q,regional=r['settings'],regionalProof=r['proof'])
    return desk,v,ident,rebuild(desk,ident)


def reference(r):
    """Analytic plane, equal-cell airspace, independent annual diversion and fleet costs."""
    need(r['plan']=='P30' and r['first']==2031 and len(r['years'])==30 and r['yearBlocked']==2048,'timeline')
    g=r['geometry']
    need((g['height'],g['pitch'],g['dx'],g['dy'],g['area'],g['cellArea'])==(50,25,50,50,10000,2500),'geometry')
    for k,d in [('low',-.2),('nominal',0),('high',.2)]:
        # Width of a wedge is 25 m per metre of excess height.
        a=g['earth'][k]
        near(a['cut'],1250*(2+d)**2,'cut')
        near(a['fill'],1250*(2-d)**2,'fill')
        near(a['net'],10000*d,'net')
    accumulated=0
    for yr,y in enumerate(r['years'],2031):
        need(y['year']==yr,'year')
        demand=20371.25 if yr<=2050 else 0
        accepted=min(demand,(494000-accumulated)*.8/1.1)
        leftover=demand-accepted
        added=accepted/.8
        accumulated=min(494000,accumulated+added*1.1)
        opened=max(1,ceil(accumulated/123500))
        capped=int(accumulated//123500)
        external=max(0,leftover-20000)
        if yr==2048:external=leftover
        for k,v in dict(placed=accepted,blocked=leftover,wasteVolume=added,dailyCover=added/10,
             remaining=494000-accumulated,liner=2500*opened,order=2625*opened,
             occupied=accumulated+1500*capped,capInstalled=1500*capped,capReserved=6000-1500*capped,
             outside=external,local=leftover-external,soil=accumulated/11+1500*capped,
             designMargin=494000-1.1*accumulated).items():near(y[k],v,'reference '+k)
    for k,v in [('open',82662.42),('closed',101342.42),('climate',78342627.84071927)]:
        near(fsum(y[k] for y in r['years']),v,'period '+k)
    need(r['scenarios']['open']['site']=='A' and r['scenarios']['closed']['site']=='B','site')
    near(r['costs']['base'],1290794.30,'investment')
    near(r['years'][0]['drainage'],687.5,'drainage')
    near(r['focus']['power'],1500000,'electricity')
    need(r['addedToInvestment'] is False and r['projectWritten'] is False and
         r['externalAcceptance']=='NOT_ASSERTED','scope')


def audit():
    d,v,q,c=parents()
    ctx=context(c)
    s=ctx['example']
    r=calculate(c,s)
    reference(r)
    checked=['plane','airspace','annual','order','fleet','ledger']
    refused=[]
    def reject(name,f):
        try:f()
        except ValueError:
            refused.append(name)
        else:raise ValueError('accepted '+name)
    for z,want in [('100',(0,0)),('101',(10000,0)),('99',(0,10000))]:
        item=calculate(c,dict(s,grid=[z]*9,error='0'))['geometry']['earth']
        need(item['low']==item['high']==item['nominal'] and
             (item['nominal']['cut'],item['nominal']['fill'])==want,'level')
        checked.append('level'+z)
    for key,grid in [('reflected',['102','100','98']*3),('rotated',['98']*3+['100']*3+['102']*3)]:
        need(geometry(ctx,dict(s,grid=grid))['earth']==r['geometry']['earth'],key)
        checked.append(key)
    for length,width in [('25','400'),('125','80')]:
        item=calculate(c,dict(s,length=length,width=width,allowance='0',focus='2031'))
        need(item['geometry']['earth']==r['geometry']['earth'] and item['focus']['order']==2500,'reshape')
        checked.append('length'+length)
    saddle=calculate(c,dict(s,grid=['101','99','101','99','101','99','101','99','101']))
    near(saddle['geometry']['earth']['nominal']['net'],0,'saddle')
    checked.append('saddle')
    for ix in range(9):
        z=s['grid'].copy();z[ix]='?'
        a=geometry(ctx,dict(s,grid=z))
        need(a['missing']==[ix] and a['earth'] is None,'gap')
    gap=calculate(c,dict(s,grid=['?']*9))
    need(b'3DFACE' not in drawing(gap) and b'withheld' in document(gap,'en') and
         annual(gap)==annual(r),'incomplete')
    checked.append('all-nine-missing')
    no_road=regional.calculate(c[-2],dict(q['regional'],fleet='0'))
    none=calculate((*c[:-1],no_road),s)
    need(all(y['open'] is None and y['closed'] is None for y in none['years']) and
         all(line.endswith(b',,') for line in annual(none).splitlines()[1:]),'no ranking')
    checked.append('no-road-rank')
    for kind in ('html','dxf','csv'):
        reject('local-'+kind,lambda:export(dict(r,canShare=False),'en',kind))
    raw=document(r,'en')
    for lang in ('tr','de','en'):
        blob=document(r,lang)
        need(unpack(blob)==(s,lang) and b'<script' not in blob and b'<iframe' not in blob,'doc')
    checked.append('three-languages')
    injected=calculate(c,dict(s,source='</td><script>42</script>',datum='X & Y',origin='declared'))
    blob=document(injected,'de')
    need(b'<script>' not in blob and b'&lt;script&gt;' in blob and b'X &amp; Y' in blob,'escape')
    checked.append('source-escape')
    for key,vals in [('width',['90','0','-1','1e2',100,None]),('length',['0','0001','NaN',False,'','100001']),
        ('allowance',['-1','51','1.000000001',0]),('error',['-0.5','101','-',True]),('focus',['2030','2061','',2048]),
        ('floor',['10001','-10001','+',' 1']),('source',['',' x','x'*121,'x\ny']),('datum',['','a\tb',' x','x'*121]),
        ('origin',['','measured',None]),('asOf',['2032-01-01','2031-02-29','20310101','',None]),
        ('grid',[[],['0']*8,['0']*10,['']*9,[None]*9,[0]*9,['1e2']*9,['10001']*9,[' 1']*9])]:
        for i,val in enumerate(vals):
            reject(key+str(i),lambda:validate(dict(s,**{key:val}),ctx))
    reject('extra',lambda:validate(dict(s,extra=True),ctx))
    reject('unknown-format',lambda:export(r,'tr','pdf'))
    reject('unknown-language',lambda:export(r,'es','html'))
    packet=dict(q,op='folio-export',confirm=True,settings=s,proof=r['proof'],language='en',format='html',release=True)
    reject('release',lambda:review(d,dict(packet,release=False)))
    reject('confirm',lambda:review(d,dict(packet,confirm=1)))
    reject('basis',lambda:review(d,dict(packet,basis='x')))
    reject('revision',lambda:review(d,dict(packet,revision=2)))
    for key in ('networkProof','siteProof','lifeProof','capitalProof','regionalProof','proof'):
        reject(key,lambda:review(d,dict(packet,**{key:'bad'})))
    for key,body in [('html',raw.replace(b'P30',b'P31')),('script',raw+b'<script>'),('truncated',raw[:-1])]:
        reject(key,lambda:review(d,dict(q,op='folio-check',confirm=True,data=b64encode(body).decode())))
    reject('duplicate',lambda:unpack(raw+raw[raw.index(b'<!--OE-CELL-1:'):]))
    reject('unsafe',lambda:unpack(b'<!doctype html><!--OE-CELL-1:'+b64encode(b'{"lang":"tr","lang":"tr"}')+b'-->'))
    # A second real allocation changes the climate ledger even if geometry and fleet agree.
    import life_cycle,capital
    network,site,life,inv,roads=c
    alt=life_cycle.calculate(network,site,dict(life['settings'],allocation='cutoff'))
    investment=capital.calculate(site,alt,inv['settings'])
    route=regional.calculate(investment,roads['settings'])
    other=dict(q,life=alt['settings'],lifeProof=alt['proof'],capitalProof=investment['proof'],regionalProof=route['proof'])
    reject('different-allocation',lambda:review(d,dict(other,op='folio-check',confirm=True,data=b64encode(raw).decode())))
    need(digest(pack(d.current(q['id'],1)))==q['recovery'] and r==calculate(c,s),'unstable')
    return dict(checks=checked,rejected=refused,years=30,faces=8,projectWritten=False)
