"""Independent private Python counterparts of the three existing characterization models.

Mass: t/day. Physical fractions and moisture: wet basis. Six-element and
biodegradable fractions: dry basis. No kinetic, yield, gas or compost coupling.
These functions are archive-replay tooling, not new public Python SDK exports.
"""
import math
import project_archive as shared

ELEMENTS=('C','H','O','N','S','P')
ATOMIC_MASSES={'C':12.011,'H':1.008,'O':15.999,'N':14.007,'S':32.06,'P':30.974}

def ordered_sum(values):
    result=0.0
    for value in values:result+=value
    return result

def fraction(value):
    shared.require(type(value) in (int,float) and math.isfinite(value) and 0<=value<=1,'Invalid component fraction')
    return value

def nonnegative(value):
    shared.require(type(value) in (int,float) and math.isfinite(value) and value>=0,'Invalid component mass')
    return value

def names(components):
    shared.require(len(components)>0,'At least one component is required')
    keys=[shared.js_trim(row['name']).lower() for row in components]
    shared.require(all(keys) and len(set(keys))==len(keys),'Component names must be unique and nonempty')

def characterize_waste(total_waste,components):
    nonnegative(total_waste);names(components)
    for row in components:fraction(row['fraction']);fraction(row['moistureFraction'])
    composition_sum=ordered_sum(row['fraction'] for row in components)
    shared.require(abs(composition_sum-1)<=1e-9,'Waste composition must add to one')
    rows=[]
    for row in components:
        wet=total_waste*row['fraction'];water=wet*row['moistureFraction'];dry=wet-water
        rows.append({**row,'wetMass':wet,'waterMass':water,'dryMass':dry})
    water=ordered_sum(row['waterMass'] for row in rows);dry=ordered_sum(row['dryMass'] for row in rows)
    result={'totalWaste':total_waste,'compositionSum':composition_sum,'components':rows,'totalWater':water,'totalDry':dry,
            'moistureFraction':ordered_sum(row['fraction']*row['moistureFraction'] for row in components),
            'dryFraction':ordered_sum(row['fraction']*(1-row['moistureFraction']) for row in components),
            'massBalanceError':total_waste-(water+dry)}
    shared.json_bytes(result)
    return result

def analyze_elemental(components,reference):
    names(components);shared.require(reference in ELEMENTS,'Invalid reference element')
    elements=dict.fromkeys(ELEMENTS,0.0);total_dry=0.0;unknown=0.0;rows=[]
    for row in components:
        dry=nonnegative(row['dryMass']);fractions=row['fractions']
        for e in ELEMENTS:fraction(fractions[e])
        shared.require(ordered_sum(fractions[e] for e in ELEMENTS)<=1+1e-12,'Element fractions exceed one')
        masses={e:dry*fractions[e] for e in ELEMENTS}
        for e in ELEMENTS:elements[e]+=masses[e]
        remainder=max(0,dry-ordered_sum(masses[e] for e in ELEMENTS));total_dry+=dry;unknown+=remainder
        rows.append({'name':row['name'],'dryMass':dry,'elementMasses':masses,'uncharacterizedDryMass':remainder})
    total_elements=ordered_sum(elements[e] for e in ELEMENTS);kmol={e:elements[e]*1000/ATOMIC_MASSES[e] for e in ELEMENTS}
    shared.require(math.isfinite(total_dry) and math.isfinite(total_elements) and all(math.isfinite(kmol[e]) for e in ELEMENTS),'Element result exceeds limits')
    amount=kmol[reference];ratios={e:kmol[e]/amount for e in ELEMENTS} if amount>0 else None
    result={'components':rows,'totalDryMass':total_dry,'totalElementMass':total_elements,'uncharacterizedDryMass':unknown,
            'elementMasses':elements,'kmol':kmol,'referenceElement':reference,'moleRatios':ratios,
            'carbonNitrogenRatio':elements['C']/elements['N'] if elements['N']>0 else None,
            'massBalanceError':total_dry-total_elements-unknown}
    # Includes ratios/C:N, which can overflow even when all component masses are finite.
    shared.json_bytes(result)
    return result

def analyze_biodegradability(components):
    names(components);rows=[]
    for row in components:
        dry=nonnegative(row['dryMass']);part=fraction(row['biodegradableFraction']);bio=dry*part
        rows.append({**row,'biodegradableDryMass':bio,'remainingDryMass':dry-bio})
    dry=ordered_sum(row['dryMass'] for row in rows);bio=ordered_sum(row['biodegradableDryMass'] for row in rows);remaining=ordered_sum(row['remainingDryMass'] for row in rows)
    result={'components':rows,'totalDryMass':dry,'biodegradableDryMass':bio,'remainingDryMass':remaining,
            'biodegradableFraction':bio/dry if dry>0 else None,'remainingFraction':remaining/dry if dry>0 else None,
            'massBalanceError':dry-bio-remaining}
    shared.json_bytes(result)
    return result
