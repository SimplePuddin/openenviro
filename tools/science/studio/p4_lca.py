"""One design-year service, three independent illustrative indicators. No aggregated score."""
from math import fsum
from bounds import need, fields, near
from p4_data import number, integer, provenance, text

UNITS={'ch4':'kg','electricity':'kWh','diesel':'L','water':'t','liner':'m2','cover':'m3','material':'t'}
METHODS={'climate':'kg CO2e','acid':'kg SO2e','nutrient':'kg PO4e'}
# Illustrative rates per declared inventory unit, not measured process or reference-method data.
def factors(year):
    sample={'ch4':['28','0','0'],'electricity':['0.5','0.003','0.0005'],'diesel':['2.6','0.018','0.002'],
            'water':['0.25','0.001','0.0004'],'liner':['2','0.004','0.001'],
            'cover':['1','0.002','0.0008'],'material':['120','0.4','0.05']}
    return dict(schema='oe-factors/1',source='OpenEnviro',version='S1',use='allow',distribution='share',
       issued='2026-12-26',accessed='2026-12-27',credit='OpenEnviro • synthetic',licence='Original example',
       region='OE-01',since=str(year),rates={k:dict(unit=UNITS[k],**dict(zip(METHODS,v))) for k,v in sample.items()},
       grid=dict(climate='0.2',acid='0.001',nutrient='0.00025'))

def check_factors(f):
    fields(f,'schema source version use distribution issued accessed credit licence region since rates grid')
    need(f['schema']=='oe-factors/1','factor')
    provenance(f)
    text(f['region'],'region')
    integer(f['since'],'since',1,9999)
    fields(f['rates'],' '.join(UNITS))
    fields(f['grid'],' '.join(METHODS))
    for key,row in list(f['rates'].items())+[('grid',f['grid'])]:
        if key!='grid':
            fields(row,'unit '+' '.join(METHODS))
            text(row['unit'],key+'-unit')
        for method in METHODS:
            if row[method]!='':number(row[method],key+'-'+method)

def inventory(r,settings,p,freight):
    # The bus is already net of process generation. Only a deficit enters supply.
    y,op,site=r['ledger'][0],r['operation'][0],r['site'][0]
    d=op['ad']['emitted']*float(settings['densityCH4'].replace(',','.'))
    near(d+site['gas']['emitted']*float(settings['densityCH4'].replace(',','.')),y['methaneKg'],'CH4')
    return [
       ('AD','ch4',d,'direct'),('LF','ch4',max(0,y['methaneKg']-d),'direct'),
       ('P2','electricity',max(0,-y['power']),'supply'),('AD','water',op['ad']['addedWater'],'supply'),
       ('LF','liner',site['linerAdded'],'supply'),('LF','cover',site['dailyCover']+site['capAdded'],'supply'),
       ('custom','electricity',p['kwh'],'supply'),('haul','diesel',freight,'fleet'),
       ('MRF','material',max(0,op['product']-p['input']),'credit'),
       ('custom','material',p['product'],'credit')]

def sum_rows(rows,by,field):
    out={}
    for group in dict.fromkeys(x[by] for x in rows):
        part=[r[field] for r in rows if r[by]==group]
        out[group]=None if None in part else fsum(part)
    return out

def scores(s,info,flows):
    f=s['factors']
    check_factors(f)
    b=s['scope']
    fields(b,'boundary unit allocation share')
    need(b['boundary'] in ('direct','supply','fleet') and b['unit'] in ('kg','t')
         and b['allocation'] in ('cutoff','substitute'),'boundary')
    need(b['boundary']!='direct' or b['allocation']=='cutoff','boundary')
    fraction=number(b['share'],'share',0,100)/100 if b['allocation']=='substitute' else 0
    number(b['share'],'share',0,100)
    denominator=info['grams']/(1000 if b['unit']=='kg' else 1000000)
    match=f['region']==info['region'] and info['year']>=int(f['since'])
    out={}
    for kind,unit in METHODS.items():
        rows=[]
        for process,flow,raw,level in flows:
            included=(level=='direct' or level=='supply' and b['boundary']!='direct'
                      or level=='fleet' and b['boundary']=='fleet' or level=='credit' and fraction>0)
            active=included and raw!=0
            qty=0 if not included else None if raw is None else raw*(-fraction if level=='credit' else 1)
            row=f['rates'][flow]
            reason='excluded' if not included else 'zero' if not active else 'route' if raw is None else 'unit' if row['unit']!=UNITS[flow] else ''
            def apply(v):
                if not active:return 0.
                return None if reason or v=='' else qty*number(v,flow)
            selected=f['grid'][kind] if match and flow=='electricity' else row[kind]
            value,fixed=apply(selected),apply(row[kind])
            rows.append(dict(process=process,flow=flow,unit=UNITS[flow],physical=raw,eligible=qty,
               level=level,active=active,reason=reason or ('factor' if value is None else 'ok'),rate=selected,
               value=value,fixed=fixed,fixedRate=row[kind]))
        count=sum(x['active'] for x in rows)
        covered=sum(x['active'] and x['value'] is not None for x in rows)
        subtotal=fsum(x['value'] for x in rows if x['value'] is not None)
        total=subtotal if covered==count else None
        fixed=None if any(x['fixed'] is None for x in rows) else fsum(x['fixed'] for x in rows)
        groups={}
        for key in ('process','flow'):
            groups[key]=sum_rows(rows,key,'value')
            groups[key+'Fixed']=sum_rows(rows,key,'fixed')
            if total is not None:near(fsum(groups[key].values()),total,'group')
            if fixed is not None:near(fsum(groups[key+'Fixed'].values()),fixed,'fixed')
        out[kind]=dict(method='OE-'+kind+' / 1',unit=unit,rows=rows,total=total,fixed=fixed,subtotal=subtotal,
            delta=None if None in (total,fixed) else total-fixed,intensity=None if total is None else total/denominator,
            denominator=denominator,covered=covered,active=count,regionalGrid=match,groups=groups)
    return out
