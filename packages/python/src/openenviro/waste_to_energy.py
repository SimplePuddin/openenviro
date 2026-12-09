"""Independent, explicit daily complete-oxidation WtE screening. No plant design."""
import math
from .errors import ValidationError

WTE_MODEL_ID = 'explicit-combustion-screening-v1'
WTE_MODEL_VERSION = '1.0.0'
WTE_NORMAL_MOLAR_VOLUME = 22.414
WTE_WATER_LATENT_MJ_PER_KG = 2.442
A = dict(C=12.01, H=1.008, O=16, N=14.01, S=32.06, Cl=35.45, Ca=40.078)
M = dict(CO2=A['C']+2*A['O'], H2O=2*A['H']+A['O'], N2=2*A['N'], O2=2*A['O'], SO2=A['S']+2*A['O'], HCl=A['H']+A['Cl'], CaOH2=A['Ca']+2*(A['O']+A['H']), CaCl2=A['Ca']+2*A['Cl'], CaSO3=A['Ca']+A['S']+3*A['O'])
ELEMENTS = ('C','H','O','N','S','Cl','ash')
FEED_KEYS = 'id wetKgPerDay moistureFraction dry fossilCarbonFraction heatingValue source'.split()
INPUT_KEYS = 'feeds auxiliaryFuel capacityKgPerHour scheduledHoursPerDay availabilityFraction minimumWasteLhvMjPerKg excessAirRatio boilerEfficiency electricFractionOfRecovered heatFractionOfRecovered heatUtilizationFraction auxElectricKwhPerDay flyAshFraction flyAshCaptureFraction calciumHydroxideKgPerDay hclCaptureFraction so2CaptureFraction source'.split()

def _exact(x, keys, label):
    if type(x) is not dict or set(x) != set(keys):
        raise ValidationError(label + ': exact fields required')

def _n(x, lo, hi, label):
    if type(x) not in (int,float) or not lo <= x <= hi or not math.isfinite(x) or (x != 0 and abs(x) < 1e-12):
        raise ValidationError(label + ': outside bounds')
    return 0.0 if x == 0 else float(x)

def _fraction(x,label):
    return _n(x,0,1,label)

def _text(x,maximum,label):
    if type(x) is not str or not x.strip() or any(ord(c)<32 or ord(c)==127 or 0xd800<=ord(c)<=0xdfff for c in x) or len(x.encode('utf-16-le'))//2>maximum:
        raise ValidationError(label+': invalid text')

def _source(x):
    _exact(x,('kind','citation'),'source')
    if x['kind'] not in ('SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'):
        raise ValidationError('source kind')
    _text(x['citation'],2000,'citation')

def _remaining(a,b,label):
    if b>a+1e-10*max(abs(a),abs(b)):
        raise ValidationError(label+': insufficient inventory')
    return max(0,a-b)

def _balance(a,b,label):
    if not math.isfinite(a) or not math.isfinite(b) or abs(a-b)>1e-8*max(1,abs(a),abs(b)):
        raise ValidationError(label+': balance failed')
    return a-b

def _ratio(a,b):
    return None if b==0 else a/b

def _validate(feed):
    _exact(feed,FEED_KEYS,'fuel')
    _text(feed['id'],160,'fuel id')
    _n(feed['wetKgPerDay'],0,1e9,'wet feed')
    moisture=_fraction(feed['moistureFraction'],'moisture')
    _fraction(feed['fossilCarbonFraction'],'fossil share')
    dry=feed['dry']; _exact(dry,ELEMENTS,'dry composition')
    for e in ELEMENTS: _fraction(dry[e],e)
    if abs(sum(dry[e] for e in ELEMENTS)-1)>1e-10:
        raise ValidationError('dry fractions must sum to one')
    c,h,o,s,cl=(dry[e]/A[e] for e in ('C','H','O','S','Cl'))
    water=_remaining(h,cl,'hydrogen for HCl')/2
    oxygen=c+water/2+s-o/2
    if oxygen < -1e-12: raise ValidationError('negative theoretical oxygen demand')
    hv=feed['heatingValue']; _exact(hv,('basis','mjPerKg'),'heating value')
    basis=hv['basis']
    if basis not in ('DRY_HHV','DRY_LHV','AS_RECEIVED_LHV'): raise ValidationError('heating value basis')
    q=_n(hv['mjPerKg'],-WTE_WATER_LATENT_MJ_PER_KG if basis=='AS_RECEIVED_LHV' else 0,150,'heating value')
    evaporate=WTE_WATER_LATENT_MJ_PER_KG*moisture
    if basis=='DRY_HHV': q-=water*M['H2O']*WTE_WATER_LATENT_MJ_PER_KG
    lhv=q if basis=='AS_RECEIVED_LHV' else q*(1-moisture)-evaporate
    chemical_dry=lhv+evaporate
    if chemical_dry < -1e-10 or chemical_dry > 150*(1-moisture)+1e-10: raise ValidationError('inconsistent heating value and dry matter')
    if dry['C']+dry['H']+dry['S']==0 and abs(chemical_dry)>1e-10: raise ValidationError('inert fuel cannot declare chemical energy')
    _source(feed['source'])
    return c,water,dry['N']/M['N2'],s,cl,max(0,oxygen),lhv

def _component(feed,v,wet):
    c,water,nitrogen,s,cl,oxygen,lhv=v
    dry=wet*(1-feed['moistureFraction']); co2=dry*c*M['CO2']; fossil=feed['fossilCarbonFraction']
    return dict(id=feed['id'],requestedWetKgPerDay=feed['wetKgPerDay'],processedWetKgPerDay=wet,unprocessedWetKgPerDay=feed['wetKgPerDay']-wet,dryKgPerDay=dry,waterKgPerDay=wet-dry,lhvMjPerKgAsReceived=lhv,energyKwhPerDay=wet*lhv/3.6,oxygenKmolPerDay=dry*oxygen,co2KgPerDay=co2,fossilCo2KgPerDay=co2*fossil,biogenicCo2KgPerDay=co2*(1-fossil),combustionWaterKgPerDay=dry*water*M['H2O'],fuelNitrogenKmolPerDay=dry*nitrogen,so2KmolPerDay=dry*s,hclKmolPerDay=dry*cl,ashKgPerDay=dry*feed['dry']['ash'])

def calculate_waste_to_energy(i: dict) -> dict:
    """Accept the same explicit JSON field contract as calculateWasteToEnergy."""
    _exact(i,INPUT_KEYS,'WtE input'); _source(i['source'])
    feeds=i['feeds']; aux=i['auxiliaryFuel']
    if type(feeds) is not list or not 1<=len(feeds)<=30: raise ValidationError('feed count must be 1..30')
    validated=[_validate(feed) for feed in feeds]
    ids=[feed['id'] for feed in feeds]
    if len(set(ids))!=len(ids): raise ValidationError('duplicate feed id')
    aux_v=None if aux is None else _validate(aux)
    if aux is not None and aux['id'] in ids: raise ValidationError('duplicate auxiliary id')
    for key,lo,hi in [('capacityKgPerHour',0,1e9),('scheduledHoursPerDay',0,24),('minimumWasteLhvMjPerKg',0,150),('excessAirRatio',1,5),('auxElectricKwhPerDay',0,1e12),('calciumHydroxideKgPerDay',0,1e9)]: _n(i[key],lo,hi,key)
    for key in 'availabilityFraction boilerEfficiency electricFractionOfRecovered heatFractionOfRecovered heatUtilizationFraction flyAshFraction flyAshCaptureFraction hclCaptureFraction so2CaptureFraction'.split(): _fraction(i[key],key)
    if i['electricFractionOfRecovered']+i['heatFractionOfRecovered']>1: raise ValidationError('energy fractions exceed unity')
    requested=sum(x['wetKgPerDay'] for x in feeds); _n(requested,0,1e9,'combined requested waste')
    capacity=i['capacityKgPerHour']*i['scheduledHoursPerDay']*i['availabilityFraction']; processed=min(requested,capacity)
    fraction=0 if requested==0 else processed/requested
    aux_mass=0 if aux is None else aux['wetKgPerDay']; _n(processed+aux_mass,0,1e9,'combined combusted mass')
    if processed==0 and (aux_mass!=0 or i['calciumHydroxideKgPerDay']!=0): raise ValidationError('inactive waste throughput cannot include fuel or reagent')
    rows=[_component(x,v,x['wetKgPerDay']*fraction) for x,v in zip(feeds,validated)]
    aux_row=None if aux is None else _component(aux,aux_v,aux_mass)
    all_rows=rows+([] if aux_row is None else [aux_row])
    def total(key): return sum(x[key] for x in all_rows)
    waste_energy=sum(x['energyKwhPerDay'] for x in rows); fuel_energy=0 if aux_row is None else aux_row['energyKwhPerDay']; chemical=waste_energy+fuel_energy
    lhv=_ratio(waste_energy*3.6,processed)
    status='NO_THROUGHPUT' if lhv is None else 'BELOW_DECLARED_MINIMUM' if lhv<i['minimumWasteLhvMjPerKg'] else 'MEETS_DECLARED_MINIMUM'
    theoretical=total('oxygenKmolPerDay'); air_o2=theoretical*i['excessAirRatio']; air_n2=air_o2*79/21; air=air_o2*M['O2']+air_n2*M['N2']
    hcl=total('hclKmolPerDay'); so2=total('so2KmolPerDay'); remove_hcl=hcl*i['hclCaptureFraction']; remove_so2=so2*i['so2CaptureFraction']
    used=(remove_hcl/2+remove_so2)*M['CaOH2']; reagent=i['calciumHydroxideKgPerDay']; unused=_remaining(reagent,used,'calcium hydroxide')
    ash=total('ashKgPerDay'); fly=ash*i['flyAshFraction']; bottom=ash-fly; captured=fly*i['flyAshCaptureFraction']; dust=fly-captured
    chloride=remove_hcl/2*M['CaCl2']; sulfite=remove_so2*M['CaSO3']; cleaning_water=(remove_hcl+remove_so2)*M['H2O']; residue=captured+chloride+sulfite+unused
    raw=dict(co2KgPerDay=total('co2KgPerDay'),waterVaporKgPerDay=total('waterKgPerDay')+total('combustionWaterKgPerDay'),nitrogenKgPerDay=(air_n2+total('fuelNitrogenKmolPerDay'))*M['N2'],oxygenKgPerDay=(air_o2-theoretical)*M['O2'],so2KgPerDay=so2*M['SO2'],hclKgPerDay=hcl*M['HCl'])
    stack=dict(raw,waterVaporKgPerDay=raw['waterVaporKgPerDay']+cleaning_water,so2KgPerDay=(so2-remove_so2)*M['SO2'],hclKgPerDay=(hcl-remove_hcl)*M['HCl'])
    volume=sum(stack[k]/M[species] for k,species in [('co2KgPerDay','CO2'),('nitrogenKgPerDay','N2'),('oxygenKgPerDay','O2'),('so2KgPerDay','SO2'),('hclKgPerDay','HCl')])*WTE_NORMAL_MOLAR_VOLUME
    raw_mass=sum(raw.values()); stack_mass=sum(stack.values())
    available=max(0,chemical); recovered=available*i['boilerEfficiency']; electricity=recovered*i['electricFractionOfRecovered']; heat=recovered*i['heatFractionOfRecovered']; useful=heat*i['heatUtilizationFraction']; losses=_remaining(available,electricity+useful,'energy allocation')
    return dict(modelId=WTE_MODEL_ID,modelVersion=WTE_MODEL_VERSION,scope='CONCEPTUAL_COMPLETE_OXIDATION',feeds=rows,auxiliaryFuel=aux_row,
        throughput=dict(requestedWetKgPerDay=requested,capacityWetKgPerDay=capacity,processedWetKgPerDay=processed,unprocessedWetKgPerDay=requested-processed,auxiliaryFuelWetKgPerDay=aux_mass,effectiveOperatingHoursPerDay=i['scheduledHoursPerDay']*i['availabilityFraction'],capacityUtilization=_ratio(processed,capacity)),
        energy=dict(wasteLhvMjPerKgAsReceived=lhv,thresholdStatus=status,wasteKwhPerDay=waste_energy,auxFuelKwhPerDay=fuel_energy,signedChemicalKwhPerDay=chemical,thermalDeficitKwhPerDay=max(0,-chemical),recoveredKwhPerDay=recovered,grossElectricKwhPerDay=electricity,auxElectricKwhPerDay=i['auxElectricKwhPerDay'],netElectricKwhPerDay=electricity-i['auxElectricKwhPerDay'],grossHeatKwhPerDay=heat,usefulHeatKwhPerDay=useful,unrecoveredOrUnusedKwhPerDay=losses),
        combustion=dict(theoreticalOxygenKgPerDay=theoretical*M['O2'],dryAirKgPerDay=air,fossilCo2KgPerDay=total('fossilCo2KgPerDay'),biogenicCo2KgPerDay=total('biogenicCo2KgPerDay'),rawGas=raw,rawGasKgPerDay=raw_mass),
        cleaning=dict(bottomAshKgPerDay=bottom,flyAshKgPerDay=fly,capturedFlyAshKgPerDay=captured,stackDustKgPerDay=dust,calciumHydroxideUsedKgPerDay=used,calciumHydroxideUnusedKgPerDay=unused,calciumChlorideKgPerDay=chloride,calciumSulfiteKgPerDay=sulfite,reactionWaterKgPerDay=cleaning_water,dryCleaningResidueKgPerDay=residue,stackGas=stack,stackGasKgPerDay=stack_mass,stackDryNm3PerDay=volume,idealSo2MgPerDryNm3=_ratio(stack['so2KgPerDay']*1e6,volume),idealHclMgPerDryNm3=_ratio(stack['hclKgPerDay']*1e6,volume),idealDustMgPerDryNm3=_ratio(dust*1e6,volume)),
        balances=dict(combustionKgPerDay=_balance(processed+aux_mass+air,raw_mass+ash,'combustion mass'),cleaningKgPerDay=_balance(raw_mass+fly+reagent,stack_mass+dust+residue,'cleaning mass'),totalKgPerDay=_balance(requested+aux_mass+air+reagent,requested-processed+bottom+residue+stack_mass+dust,'total mass'),carbonDioxideKgPerDay=_balance(raw['co2KgPerDay'],total('fossilCo2KgPerDay')+total('biogenicCo2KgPerDay'),'carbon split'),energyKwhPerDay=_balance(available,electricity+useful+losses,'energy')))
