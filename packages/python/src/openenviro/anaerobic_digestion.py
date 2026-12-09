"""Conceptual steady-state CHONS anaerobic digestion, using the shared AD JSON
contract (camelCase keys intentionally match TypeScript and portable records).
All daily masses are kg/day; gas volumes are dry normal m3 at 0 C, 101.325 kPa.
This is an independent implementation, not a binding to JavaScript.
"""
from __future__ import annotations
from math import isfinite
from .errors import ValidationError
from ._validation import finite_number

AD_MODEL_ID = 'explicit-chons-ad-screening-v1'
AD_MODEL_VERSION = '1.0.0'
AD_NORMAL_MOLAR_VOLUME = 22.414
AD_ELEMENTS = ('C', 'H', 'O', 'N', 'S')
ATOMIC = {'C': 12.01, 'H': 1.008, 'O': 16., 'N': 14.01, 'S': 32.06}
AD_LIMITS = {'feeds': 30, 'massKgPerDay': 1e9, 'volumeM3': 1e12,
             'energyKwhPerDay': 1e12, 'minPositive': 1e-9}
FEED_KEYS = ('id wetKgPerDay totalSolidsFraction volatileFractionOfSolids '
             'degradableFractionOfVs conversionFraction substrate source').split()
INPUT_KEYS = ('feeds addedWaterKgPerDay slurryDensityKgPerM3 minHrtDays maxOlrKgVsPerM3Day '
              'workingVolumeFraction regime inletTempC reactorTempC slurryHeatCapacityKjPerKgK '
              'heatLossKwhPerDay auxElectricKwhPerDay gasCaptureFraction chpFractionOfCaptured '
              'flareFractionOfCaptured chpDestructionFraction flareDestructionFraction '
              'methaneLhvKwhPerNm3 chpElectricEfficiency chpHeatEfficiency ammoniaRetainedFraction '
              'sulfideRetainedFraction cakeSolidsFraction cakeWaterFraction cakeSolutesFraction source').split()
FRACTIONS = ('gasCaptureFraction chpFractionOfCaptured flareFractionOfCaptured '
             'chpDestructionFraction flareDestructionFraction chpElectricEfficiency chpHeatEfficiency '
             'ammoniaRetainedFraction sulfideRetainedFraction cakeSolidsFraction cakeWaterFraction cakeSolutesFraction').split()


def _object(value, keys, label):
    if type(value) is not dict or set(value) != set(keys):
        raise ValidationError(f'{label}: exact fields required')


def _number(value, low, high, label):
    value = finite_number(value, label)
    if not low <= value <= high or 0 < value < 1e-12:
        raise ValidationError(f'{label}: outside bounds')
    return value


def _fraction(value, label):
    return _number(value, 0., 1., label)


def _text(value, maximum, label):
    if (type(value) is not str or not value.strip('\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff')
            or len(value.encode('utf-16-le', errors='surrogatepass')) // 2 > maximum
            or any(ord(x) < 32 or ord(x) == 127 or 0xd800 <= ord(x) <= 0xdfff for x in value)):
        raise ValidationError(f'{label}: invalid text')


def _source(value):
    _object(value, ('kind', 'citation'), 'source')
    if value['kind'] not in ('SYNTHETIC', 'ASSUMPTION', 'PUBLISHED', 'MEASURED'):
        raise ValidationError('source kind')
    _text(value['citation'], 2000, 'citation')


def _sum(values):
    # Sequential binary64 addition matches the cross-language evaluation order.
    result = 0.
    for value in values:
        result += value
    return result


def _close(a, b, label):
    if not isfinite(a) or not isfinite(b) or abs(a-b) > 1e-8*max(1., abs(a), abs(b)):
        raise ValidationError(f'{label}: balance failed')


def _remainder(total, used, label):
    if used > total+1e-10*max(abs(total), abs(used)):
        raise ValidationError(f'{label}: insufficient inventory')
    return max(0., total-used)


def _ratio(a, b):
    return None if b == 0 else a/b


def _validate_feed(f):
    _object(f, FEED_KEYS, 'feed')
    _text(f['id'], 160, 'feed ID')
    _number(f['wetKgPerDay'], 0, AD_LIMITS['massKgPerDay'], 'wet mass')
    for name in ('totalSolidsFraction', 'volatileFractionOfSolids', 'degradableFractionOfVs', 'conversionFraction'):
        _fraction(f[name], name)
    c = f['substrate']
    _object(c, AD_ELEMENTS, 'CHONS substrate')
    for e in AD_ELEMENTS:
        _fraction(c[e], e)
    if abs(_sum(c[e] for e in AD_ELEMENTS)-1.) > 1e-10 or c['C'] <= 0:
        raise ValidationError('CHONS fractions must sum to one and contain carbon')
    _source(f['source'])


def _reaction(mass, composition):
    # Independent implementation of molar elemental balances. The hydrogen
    # allocation after NH3/H2S formation and oxygen balance determines CH4/CO2.
    c, h, o, n, s = (mass*composition[e]/ATOMIC[e] for e in AD_ELEMENTS)
    ch4 = (4*c+h-2*o-3*n-2*s)/8
    co2 = c-ch4
    tolerance = 1e-12*max(c,h,o,n,s)
    if min(ch4,co2) < -tolerance:
        raise ValidationError('Negative gas coefficient: outside CHONS stoichiometric model')
    ch4,co2 = (0. if abs(ch4)<=tolerance else ch4),(0. if abs(co2)<=tolerance else co2)
    water = 2*co2-o
    if abs(water)<=tolerance:water=0.
    methane_mass = ch4*(ATOMIC['C']+4*ATOMIC['H'])
    co2_mass = co2*(ATOMIC['C']+2*ATOMIC['O'])
    nh3 = n*(ATOMIC['N']+3*ATOMIC['H'])
    h2s = s*(ATOMIC['S']+2*ATOMIC['H'])
    water_mass = water*(2*ATOMIC['H']+ATOMIC['O'])
    error = mass+water_mass-methane_mass-co2_mass-nh3-h2s
    _close(mass+water_mass,methane_mass+co2_mass+nh3+h2s,'reaction mass')
    atoms = {'C':c-ch4-co2, 'H':h+2*water-4*ch4-3*n-2*s, 'O':o+water-2*co2, 'N':n-n, 'S':s-s}
    for e,v in atoms.items():
        if abs(v) > 1e-10*max(1.,c,h,o,n,s,abs(water)):
            raise ValidationError('reaction atoms '+e)
    return {'methaneNm3PerDay':ch4*AD_NORMAL_MOLAR_VOLUME,'carbonDioxideNm3PerDay':co2*AD_NORMAL_MOLAR_VOLUME,
            'methaneKgPerDay':methane_mass,'carbonDioxideKgPerDay':co2_mass,'ammoniaEquivalentKgPerDay':nh3,
            'sulfideEquivalentKgPerDay':h2s,'reactionWaterKgPerDay':water_mass,'reactionErrorKgPerDay':error,
            'atomErrorsKmolPerDay':atoms}


def calculate_anaerobic_digestion(input: dict) -> dict:
    """Calculate explicit AD scenario. No default data or hidden yield assumptions."""
    _object(input, INPUT_KEYS, 'AD input')
    a=input
    if type(a['feeds']) is not list or not 1 <= len(a['feeds']) <= AD_LIMITS['feeds']:
        raise ValidationError('Feed count must be 1..30')
    ids=set()
    for f in a['feeds']:
        _validate_feed(f)
        if f['id'] in ids:
            raise ValidationError('Duplicate feed ID')
        ids.add(f['id'])
    _source(a['source'])
    bounds={'addedWaterKgPerDay':(0,1e9),'slurryDensityKgPerM3':(1e-9,5000),
            'minHrtDays':(1e-9,10000),'maxOlrKgVsPerM3Day':(1e-9,10000),'workingVolumeFraction':(1e-9,1),
            'inletTempC':(0,100),'slurryHeatCapacityKjPerKgK':(1e-9,10),'heatLossKwhPerDay':(0,1e12),
            'auxElectricKwhPerDay':(0,1e12),'methaneLhvKwhPerNm3':(1e-9,20)}
    if a['regime'] not in ('MESOPHILIC','THERMOPHILIC'):
        raise ValidationError('Temperature regime')
    bounds['reactorTempC']=(30,40) if a['regime']=='MESOPHILIC' else (50,65)
    for name,(low,high) in bounds.items():
        _number(a[name],low,high,name)
    for name in FRACTIONS:
        _fraction(a[name],name)
    if a['chpFractionOfCaptured']+a['flareFractionOfCaptured']>1 or a['chpElectricEfficiency']+a['chpHeatEfficiency']>1:
        raise ValidationError('Gas routing or energy efficiencies exceed unity')
    rows=[]
    for f in a['feeds']:
        wet=f['wetKgPerDay']; dry=wet*f['totalSolidsFraction']; vs=dry*f['volatileFractionOfSolids']
        eligible=vs*f['degradableFractionOfVs']; converted=eligible*f['conversionFraction']
        _reaction(1.,f['substrate'])
        theory=_reaction(eligible,f['substrate']); actual=_reaction(converted,f['substrate'])
        rows.append({'id':f['id'],'wetKgPerDay':wet,'solidsKgPerDay':dry,'waterKgPerDay':wet-dry,'vsKgPerDay':vs,
                     'eligibleVsKgPerDay':eligible,'convertedVsKgPerDay':converted,'theoretical':theory,'actual':actual,
                     'theoreticalMethaneNm3PerKgVs':_ratio(theory['methaneNm3PerDay'],vs),'actualMethaneNm3PerKgVs':_ratio(actual['methaneNm3PerDay'],vs)})
    total=lambda key:_sum(row[key] for row in rows)
    wet,solids,vs,eligible,converted=(total(key) for key in ('wetKgPerDay','solidsKgPerDay','vsKgPerDay','eligibleVsKgPerDay','convertedVsKgPerDay'))
    water=total('waterKgPerDay')+a['addedWaterKgPerDay']; slurry=wet+a['addedWaterKgPerDay']
    _number(slurry,0,1e9,'combined slurry')
    q=slurry/a['slurryDensityKgPerM3']; vh=q*a['minHrtDays']; vo=vs/a['maxOlrKgVsPerM3Day']; v=max(vh,vo); gross=v/a['workingVolumeFraction']
    _number(gross,0,1e12,'gross volume')
    gas_total=lambda key:_sum(row['actual'][key] for row in rows)
    ch4,co2,ch4kg,co2kg,nh3,h2s,rwater=(gas_total(key) for key in ('methaneNm3PerDay','carbonDioxideNm3PerDay','methaneKgPerDay','carbonDioxideKgPerDay','ammoniaEquivalentKgPerDay','sulfideEquivalentKgPerDay','reactionWaterKgPerDay'))
    free=_remainder(water,rwater,'reaction water'); residual=_remainder(solids,converted,'residual structural solids'); rvs=_remainder(vs,converted,'residual VS')
    retained_n=nh3*a['ammoniaRetainedFraction']; retained_s=h2s*a['sulfideRetainedFraction']; retained=retained_n+retained_s
    side_n=nh3-retained_n;side_s=h2s-retained_s; digestate=residual+free+retained
    def split(sf,wf,df):
        return {'structuralSolidsKgPerDay':residual*sf,'residualVsKgPerDay':rvs*sf,'freeWaterKgPerDay':free*wf,
                'ammoniaEquivalentKgPerDay':retained_n*df,'sulfideEquivalentKgPerDay':retained_s*df,'wetKgPerDay':residual*sf+free*wf+retained*df}
    f1,f2,f3=(a[name] for name in ('cakeSolidsFraction','cakeWaterFraction','cakeSolutesFraction'))
    cake,liquid=split(f1,f2,f3),split(1-f1,1-f2,1-f3)
    captured=ch4*a['gasCaptureFraction']; fugitive=ch4-captured; chp=captured*a['chpFractionOfCaptured']; flare=captured*a['flareFractionOfCaptured']
    other=_remainder(captured,chp+flare,'captured gas routing'); chp_ox=chp*a['chpDestructionFraction']; flare_ox=flare*a['flareDestructionFraction']; slip=(chp-chp_ox)+(flare-flare_ox); emitted=fugitive+slip
    fuel=chp_ox*a['methaneLhvKwhPerNm3']; electric=fuel*a['chpElectricEfficiency']; heat=fuel*a['chpHeatEfficiency']
    sensible=slurry*a['slurryHeatCapacityKjPerKgK']*max(0,a['reactorTempC']-a['inletTempC'])/3600; demand=sensible+a['heatLossKwhPerDay']
    _number(fuel,0,1e12,'CHP energy');_number(demand,0,1e12,'heat demand')
    output=digestate+ch4kg+co2kg+side_n+side_s
    _close(slurry,output,'whole digester mass');_close(digestate,cake['wetKgPerDay']+liquid['wetKgPerDay'],'digestate split');_close(ch4,emitted+chp_ox+flare_ox+other,'methane routing')
    theory=_sum(row['theoretical']['methaneNm3PerDay'] for row in rows)
    warnings=['CONCEPTUAL_STEADY_STATE_NOT_KINETICS_OR_FIELD_DESIGN','CHONS_ELIGIBLE_VS_IS_EXPLICIT_NOT_BULK_WASTE_CHEMISTRY','NH3_H2S_EQUIVALENT_PARTITION_IS_ASSUMED_NOT_EQUILIBRIUM','DIGESTATE_STRUCTURAL_SOLIDS_NOT_MEASURED_TS','NO_SAFETY_HYGIENE_EMISSIONS_OR_PRODUCT_CERTIFICATION','SOURCE_DECLARATIONS_NOT_INDEPENDENTLY_VERIFIED']
    if _sum(row['theoretical']['reactionWaterKgPerDay'] for row in rows)>water+1e-8*max(1,water):warnings.append('THEORETICAL_CONVERSION_REQUIRES_ADDITIONAL_WATER')
    if slurry==0:warnings.append('ZERO_SLURRY')
    if other>0:warnings.append('CAPTURED_OTHER_METHANE_FATE_UNASSIGNED')
    if heat<demand:warnings.append('NET_HEAT_DEFICIT')
    if electric<a['auxElectricKwhPerDay']:warnings.append('NET_ELECTRIC_DEFICIT')
    return {'modelId':AD_MODEL_ID,'modelVersion':AD_MODEL_VERSION,'volumeBasis':'dry ideal gas at 0 C and 101.325 kPa; CH4 and CO2 only','feeds':rows,
      'feedTotals':{'wetKgPerDay':wet,'addedWaterKgPerDay':a['addedWaterKgPerDay'],'slurryKgPerDay':slurry,'structuralSolidsKgPerDay':solids,'freeWaterKgPerDay':water,'vsKgPerDay':vs,'eligibleVsKgPerDay':eligible,'convertedVsKgPerDay':converted,'slurrySolidsFraction':_ratio(solids,slurry)},
      'reactor':{'flowM3PerDay':q,'hrtVolumeM3':vh,'olrVolumeM3':vo,'workingVolumeM3':v,'grossVolumeM3':gross,'achievedHrtDays':_ratio(v,q),'achievedOlrKgVsPerM3Day':_ratio(vs,v)},
      'gas':{'theoreticalMethaneNm3PerDay':theory,'methaneNm3PerDay':ch4,'carbonDioxideNm3PerDay':co2,'methaneKgPerDay':ch4kg,'carbonDioxideKgPerDay':co2kg,'totalDryCh4Co2Nm3PerDay':ch4+co2,'methaneFraction':_ratio(ch4,ch4+co2),'actualMethaneNm3PerKgVs':_ratio(ch4,vs),'theoreticalMethaneNm3PerKgVs':_ratio(theory,vs),'ammoniaEquivalentKgPerDay':nh3,'sulfideEquivalentKgPerDay':h2s,'reactionWaterKgPerDay':rwater},
      'digestate':{'wetKgPerDay':digestate,'structuralSolidsKgPerDay':residual,'residualVsKgPerDay':rvs,'freeWaterKgPerDay':free,'retainedAmmoniaEquivalentKgPerDay':retained_n,'retainedSulfideEquivalentKgPerDay':retained_s,'separateAmmoniaEquivalentKgPerDay':side_n,'separateSulfideEquivalentKgPerDay':side_s,'cake':cake,'liquid':liquid},
      'methaneManagement':{'capturedNm3PerDay':captured,'fugitiveNm3PerDay':fugitive,'chpFeedNm3PerDay':chp,'flareFeedNm3PerDay':flare,'otherCapturedNm3PerDay':other,'chpOxidizedNm3PerDay':chp_ox,'flareOxidizedNm3PerDay':flare_ox,'slipNm3PerDay':slip,'emittedNm3PerDay':emitted,'emittedKgPerDay':emitted*(ATOMIC['C']+4*ATOMIC['H'])/AD_NORMAL_MOLAR_VOLUME},
      'energy':{'chpFuelKwhPerDay':fuel,'grossElectricKwhPerDay':electric,'grossHeatKwhPerDay':heat,'unrecoveredChpKwhPerDay':max(0.,fuel-electric-heat),'auxElectricKwhPerDay':a['auxElectricKwhPerDay'],'sensibleHeatKwhPerDay':sensible,'heatLossKwhPerDay':a['heatLossKwhPerDay'],'totalHeatDemandKwhPerDay':demand,'netElectricKwhPerDay':electric-a['auxElectricKwhPerDay'],'netHeatKwhPerDay':heat-demand},
      'balances':{'massErrorKgPerDay':slurry-output,'waterErrorKgPerDay':water-rwater-free,'digestateErrorKgPerDay':digestate-cake['wetKgPerDay']-liquid['wetKgPerDay'],'methaneErrorNm3PerDay':ch4-emitted-chp_ox-flare_ox-other},'warnings':warnings}
