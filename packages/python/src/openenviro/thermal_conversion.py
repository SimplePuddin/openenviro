"""Independent declared-yield thermal mass and chemical-energy ledgers.

No reactor simulation, equipment sizing, emission or permit prediction.
"""
import math
from .errors import ValidationError

ELEMENTS = ('C', 'H', 'O', 'N', 'S', 'Cl', 'ash')
SPECIES = ('CO', 'H2', 'CO2', 'CH4', 'N2', 'H2O', 'H2S', 'NH3', 'HCl', 'O2')
A = dict(C=12.01, H=1.008, O=16, N=14.01, S=32.06, Cl=35.45, ash=0)
ATOMS = dict(CO=dict(C=1,O=1),H2=dict(H=2),CO2=dict(C=1,O=2),CH4=dict(C=1,H=4),N2=dict(N=2),H2O=dict(H=2,O=1),H2S=dict(H=2,S=1),NH3=dict(N=1,H=3),HCl=dict(H=1,Cl=1),O2=dict(O=2))
WATER_H = 2*A['H']/(2*A['H']+A['O'])


def _exact(x, keys, label):
    if type(x) is not dict or set(x) != set(keys):
        raise ValidationError(label+': exact data fields required')


def _n(x, maximum, label):
    if type(x) not in (int,float) or not 0 <= x <= maximum or not math.isfinite(x) or 0 < x < 1e-12:
        raise ValidationError(label+': outside bounds')
    return 0.0 if x == 0 else float(x)


def _source(x):
    _exact(x, ('kind','citation'), 'source')
    c=x['citation']
    if x['kind'] not in ('SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED') or type(c) is not str or not c.strip() or any(ord(s)<32 or ord(s)==127 or 0xd800<=ord(s)<=0xdfff for s in c) or len(c.encode('utf-16-le'))//2>2000:
        raise ValidationError('invalid source declaration')


def _el(fn): return {e:fn(e) for e in ELEMENTS}


def _sum(values):
    # Match the explicit ordered IEEE-754 accumulation used by TypeScript.
    # Python 3.12+ built-in sum uses a different compensated algorithm.
    total=0.0
    for value in values:total+=value
    return total

def _total(x): return _sum(x[e] for e in ELEMENTS)
def _ratio(a,b): return None if b==0 else a/b


def _close(a,b,label):
    if abs(a-b)>1e-10*max(1,abs(a),abs(b)):
        raise ValidationError(label+': conservation mismatch')


def _prepare(feed,op,yields):
    _exact(feed, ('requestedWetKgPerDay','moistureFraction','dry','dryLhvMjPerKg','source'), 'feed')
    _source(feed['source']); _source(yields)
    for k,m in (('requestedWetKgPerDay',1e9),('moistureFraction',1),('dryLhvMjPerKg',150)):
        _n(feed[k],m,k)
    d=feed['dry']; _exact(d,ELEMENTS,'dry elements')
    for e in ELEMENTS: _n(d[e],1,e)
    _close(_total(d),1,'dry fractions')
    if d['C']+d['H']+d['S']==0 and feed['dryLhvMjPerKg']!=0: raise ValidationError('inert dry feed energy')
    _exact(op,('capacityWetKgPerHour','scheduledHoursPerDay','availabilityFraction','deliveredHeatMjPerKgWetFeed','auxElectricKwhPerKgWetFeed','source'),'operation'); _source(op['source'])
    for k,m in (('capacityWetKgPerHour',1e9),('scheduledHoursPerDay',24),('availabilityFraction',1),('deliveredHeatMjPerKgWetFeed',150),('auxElectricKwhPerKgWetFeed',100)):
        _n(op[k],m,k)
    capacity=op['capacityWetKgPerHour']*op['scheduledHoursPerDay']*op['availabilityFraction']
    p=min(feed['requestedWetKgPerDay'],capacity); w=feed['moistureFraction']; dry=1-w
    inventory=_el(lambda e:d[e]*dry+(w*WATER_H if e=='H' else w*(1-WATER_H) if e=='O' else 0))
    return capacity,p,dry,inventory,feed['dryLhvMjPerKg']*dry


def _product(p,label):
    _exact(p,('elementsKgPerKgWetFeed','chemicalEnergyMjPerKgWetFeed'),label)
    _exact(p['elementsKgPerKgWetFeed'],ELEMENTS,label+' elements')
    el=_el(lambda e:_n(p['elementsKgPerKgWetFeed'][e],100,label+' '+e))
    energy=_n(p['chemicalEnergyMjPerKgWetFeed'],300,label+' energy')
    if energy>0 and (_total(el)==0 or el['C']+el['H']+el['S']==0):raise ValidationError(label+': positive energy without combustible elements')
    return el,energy


def _ledger(technology,feed,op,base,inventory,products,agent):
    capacity,p,dry,_,feed_energy=base
    output=_el(lambda e:_sum(x[0][e] for x in products.values()))
    for e in ELEMENTS:
        if abs(inventory[e]-output[e])>1e-10*max(inventory[e],output[e]): raise ValidationError(e+': elemental conservation mismatch')
    _close(1+agent,_total(output),'total mass')
    product_energy=_sum(x[1] for x in products.values()); available=feed_energy+op['deliveredHeatMjPerKgWetFeed']
    if product_energy>available+1e-10*max(1,available,product_energy):raise ValidationError('declared product chemical energy exceeds feed plus delivered heat')
    return dict(technology=technology,scope='DECLARED_YIELD_SCREENING',
        throughput=dict(requestedWetKgPerDay=feed['requestedWetKgPerDay'],capacityWetKgPerDay=capacity,processedWetKgPerDay=p,bypassWetKgPerDay=feed['requestedWetKgPerDay']-p,dryFeedKgPerDay=p*dry,feedWaterKgPerDay=p*feed['moistureFraction'],agentKgPerDay=p*agent),
        mass=dict(inputKgPerDay=_total(inventory)*p,productKgPerDay=_total(output)*p,inputElementsKgPerDay=_el(lambda e:inventory[e]*p),productElementsKgPerDay=_el(lambda e:output[e]*p),elementResidualKgPerDay=_el(lambda e:(inventory[e]-output[e])*p),residualKgPerDay=(_total(inventory)-_total(output))*p),
        products={k:dict(massKgPerDay=_total(el)*p,elementsKgPerDay=_el(lambda e:el[e]*p),chemicalEnergyKwhPerDay=energy*p/3.6) for k,(el,energy) in products.items()},
        energy=dict(feedChemicalKwhPerDay=feed_energy*p/3.6,deliveredHeatKwhPerDay=op['deliveredHeatMjPerKgWetFeed']*p/3.6,importedElectricKwhPerDay=op['auxElectricKwhPerKgWetFeed']*p,productChemicalKwhPerDay=product_energy*p/3.6,unallocatedLhvLedgerKwhPerDay=(available-product_energy)*p/3.6,productToFeedChemicalRatio=_ratio(product_energy*p,feed_energy*p)),
        carbonToProductsFraction=None if p==0 or inventory['C']==0 else {k:el['C']/inventory['C'] for k,(el,_) in products.items()})


def calculate_pyrolysis(i:dict)->dict:
    """Indirect oxygen-free boundary, with four explicitly declared products."""
    _exact(i,('feed','operation','products','yieldSource'),'pyrolysis')
    base=_prepare(i['feed'],i['operation'],i['yieldSource'])
    names=('char','organicCondensate','noncondensableGas','aqueous'); _exact(i['products'],names,'pyrolysis products')
    products={k:_product(i['products'][k],k) for k in names}
    return _ledger('PYROLYSIS',i['feed'],i['operation'],base,base[3],products,0)


def calculate_gasification(i:dict)->dict:
    """Gasifying-agent mass and declared raw-gas species; not equilibrium."""
    _exact(i,('feed','operation','agent','products','yieldSource'),'gasification')
    base=_prepare(i['feed'],i['operation'],i['yieldSource']); a=i['agent']
    _exact(a,('oxygenKgPerKgWetFeed','nitrogenKgPerKgWetFeed','steamKgPerKgWetFeed','source'),'gasifying agent'); _source(a['source'])
    o=_n(a['oxygenKgPerKgWetFeed'],20,'agent oxygen'); nitrogen=_n(a['nitrogenKgPerKgWetFeed'],80,'agent nitrogen'); steam=_n(a['steamKgPerKgWetFeed'],20,'agent steam')
    if o+steam==0 or base[3]['C']==0:raise ValidationError('gasification requires carbon feed and declared oxygen and/or steam')
    d=i['feed']['dry']; h=d['H']/A['H']-d['Cl']/A['Cl']
    if h < -1e-12:raise ValidationError('oxidation reference lacks hydrogen for HCl')
    demand=base[2]*(d['C']/A['C']+max(0,h)/4+d['S']/A['S']-d['O']/(2*A['O']))*2*A['O']
    if demand<=0 or o>=demand:raise ValidationError('gasification screening requires substoichiometric added oxygen')
    inventory=_el(lambda e:base[3][e]+(steam*WATER_H if e=='H' else o+steam*(1-WATER_H) if e=='O' else nitrogen if e=='N' else 0))
    names=('solidResidue','tar','aqueous','rawGas'); _exact(i['products'],names,'gasification products'); g=i['products']['rawGas']
    _exact(g,('speciesKgPerKgWetFeed','chemicalEnergyMjPerKgWetFeed'),'raw gas'); _exact(g['speciesKgPerKgWetFeed'],SPECIES,'gas species')
    sp={k:_n(g['speciesKgPerKgWetFeed'][k],100,k) for k in SPECIES}
    def molar(k):return _sum(ATOMS[k].get(e,0)*A[e] for e in ELEMENTS)
    ge=_el(lambda e:_sum(sp[k]*ATOMS[k].get(e,0)*A[e]/molar(k) for k in SPECIES))
    if sp['CO']+sp['H2']==0:raise ValidationError('declared raw gas must include CO or H2')
    products={k:_product(i['products'][k],k) for k in names[:-1]};products['rawGas']=_product(dict(elementsKgPerKgWetFeed=ge,chemicalEnergyMjPerKgWetFeed=g['chemicalEnergyMjPerKgWetFeed']),'raw gas')
    r=_ledger('GASIFICATION',i['feed'],i['operation'],base,inventory,products,o+nitrogen+steam)
    p=base[1]; dry_moles=_sum(sp[k]/molar(k) for k in SPECIES if k!='H2O')
    r['gasification']=dict(oxygenKgPerDay=o*p,nitrogenKgPerDay=nitrogen*p,steamKgPerDay=steam*p,referenceCompleteOxidationOxygenKgPerDay=demand*p,oxygenEquivalenceRatio=None if p==0 else o/demand,rawGasSpeciesKgPerDay={k:sp[k]*p for k in SPECIES},dryGasKmolPerDay=dry_moles*p,dryGasMoleFractions=None if p==0 else {k:sp[k]/molar(k)/dry_moles for k in SPECIES if k!='H2O'},coPlusH2DryMoleFraction=None if p==0 else (sp['CO']/molar('CO')+sp['H2']/molar('H2'))/dry_moles,rawGasCarbonFraction=None if p==0 else ge['C']/inventory['C'])
    return r
