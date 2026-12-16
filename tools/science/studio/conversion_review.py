"""Declared-yield pyrolysis/gasification on an issued residual component.

The SDK validates elemental and chemical-energy conservation. Product yields,
agent and energy inputs are declarations, not predicted reactor performance.
"""
from copy import deepcopy
from math import fsum
from pathlib import Path
import re
from bounds import fields, need, num, near, sha, encode, parse
from bridge import digest
from process_review import inventory, selection, MAX_PROCESS_RECORD
from openenviro import thermal_conversion as engine

TECHS=('pyrolysis','gasification')
PRODUCTS={'pyrolysis':('char','organicCondensate','noncondensableGas','aqueous'),
          'gasification':('solidResidue','tar','aqueous','rawGas')}
COMMON=('dryLhvMjPerKg','ashDryFraction','deliveredHeatMjPerKgWetFeed','auxElectricKwhPerKgWetFeed')
AGENT=('oxygenKgPerKgWetFeed','nitrogenKgPerKgWetFeed','steamKgPerKgWetFeed')
LIMITS=['Declared yields and chemical energy only; not reactor kinetics, equilibrium or recovered power.',
        'Element and energy declarations per kg wet feed; explicit separate gasifying agent and imported electricity.',
        'Single pre-decay residual component and represented-day average capacity. No joint feed mixture or peak sizing.',
        'No certified product quality, verified outlet, avoided emissions, sale, or avoided disposal credit.',
        'Original annual reference plan and live city remain unchanged.']

def product_keys(tech,p):
    return tuple(p+'_'+e for e in (engine.SPECIES if tech=='gasification' and p=='rawGas' else engine.ELEMENTS))+(p+'_energy',)

def setting_keys(tech):
    need(tech in TECHS,'Unknown conversion technology')
    return COMMON+(AGENT if tech=='gasification' else ())+tuple(k for p in PRODUCTS[tech] for k in product_keys(tech,p))

def examples():
    """Explicit optional Food teaching fixture. Not estimated yields for real waste."""
    wet=dict(C=.18,H=.024+.6*engine.WATER_H,O=.14+.6*(1-engine.WATER_H),N=.01,S=.0008,Cl=.0012,ash=.044)
    def product(**kwargs):return {e:kwargs.get(e,0.) for e in engine.ELEMENTS}
    def flat(tech,products,energies,agent=None):
        s=dict(dryLhvMjPerKg=20,ashDryFraction=.11,deliveredHeatMjPerKgWetFeed=1,auxElectricKwhPerKgWetFeed=.04)
        if agent:s.update(agent)
        for p in PRODUCTS[tech]:
            s.update({p+'_'+k:v for k,v in products[p].items()});s[p+'_energy']=energies[p]
        return s
    pyro={'char':product(C=.1,H=.002,O=.01,N=.003,S=.0002,Cl=.0002,ash=.044),
          'organicCondensate':product(C=.045,H=.01,O=.03,N=.001,S=.0001,Cl=.0002),
          'noncondensableGas':product(C=.025,H=.01,O=.03,N=.003,S=.0001,Cl=.0002)}
    pyro['aqueous']={e:wet[e]-fsum(p[e] for p in pyro.values()) for e in engine.ELEMENTS}
    agent=dict(oxygenKgPerKgWetFeed=.05,nitrogenKgPerKgWetFeed=.1,steamKgPerKgWetFeed=.1)
    gas=dict.fromkeys(engine.SPECIES,0.);gas.update(CO=.08,H2=.006,CO2=.04,N2=.09,H2O=.1,CH4=.01)
    gas_elements={e:fsum(gas[k]*engine.ATOMS[k].get(e,0)*engine.A[e]/fsum(engine.ATOMS[k].get(j,0)*engine.A[j] for j in engine.ELEMENTS) for k in engine.SPECIES) for e in engine.ELEMENTS}
    solid=product(C=.07,H=.002,O=.01,N=.003,S=.0002,Cl=.0002,ash=.044)
    tar=product(C=.02,H=.006,O=.012,N=.001,S=.0001,Cl=.0001)
    inv=dict(wet);inv['H']+=.1*engine.WATER_H;inv['O']+=.05+.1*(1-engine.WATER_H);inv['N']+=.1
    aqueous={e:inv[e]-solid[e]-tar[e]-gas_elements[e] for e in engine.ELEMENTS}
    # Guard against negative residual or binary cancellation at an exact zero.
    need(all(v>=-1e-14 for v in aqueous.values()),'Synthetic fixture does not close')
    aqueous={k:0. if abs(v)<1e-14 else v for k,v in aqueous.items()}
    return dict(pyrolysis=flat('pyrolysis',pyro,dict(char=3,organicCondensate=2,noncondensableGas=1,aqueous=0)),
                gasification=flat('gasification',dict(solidResidue=solid,tar=tar,aqueous=aqueous,rawGas=gas),dict(solidResidue=2,tar=1,aqueous=0,rawGas=2),agent))

def validate(q,ack=True):
    fields(q,'plan material technology fraction capacityTDay source settings acknowledged')
    need(type(q['plan']) is str and re.fullmatch('[0-9a-f]{64}',q['plan']),'Select an issued plan')
    need(type(q['material']) is str and re.fullmatch('[A-Za-z][A-Za-z0-9_]{0,20}',q['material']),'Select a material')
    tech=q['technology'];need(tech in TECHS,'Choose declared-yield conversion')
    num(q['fraction'],1e-8,1,'routing fraction');num(q['capacityTDay'],1e-8,1e6,'effective wet t/day')
    note=q['source'];need(type(note) is str and 0<len(note.strip())<=500 and len(note)<=500 and all(32<=ord(c)!=127 and not 0xd800<=ord(c)<=0xdfff for c in note),'Explicit assumption source required')
    need(not re.search(r'(?i)(?:sk-|gh[pousr]_)[a-z0-9_-]{12,}|bearer\s+\S+|private key|(?:api[_ -]?key|password|secret|access[_ -]?token)\s*[:=]',note),'Credential-like source text refused')
    need(type(q['acknowledged']) is bool and (q['acknowledged'] or not ack),'Explicit process acknowledgement required')
    s=q['settings'];fields(s,' '.join(setting_keys(tech)))
    for k in setting_keys(tech):
        hi=1 if k=='ashDryFraction' else 150 if k in ('dryLhvMjPerKg','deliveredHeatMjPerKgWetFeed') else 20 if k in (AGENT[0],AGENT[2]) else 80 if k==AGENT[1] else 300 if k.endswith('_energy') else 100
        num(s[k],0,hi,k)
    return q

def source(parent,b,q):
    from process_review import __file__ as inventory_code
    p,m=selection(parent,q)
    return dict(studyBinding=parent['binding'],profileSha256=b['profileSha256'],archiveSha256=b['archiveSha256'],reviewSha256=b['reviewSha256'],project=b['project'],revision=b['revision'],plan=p['id'],planPreview=p['preview'],material=m['id'],siteSha256=sha(parent['files']['site.json']),algorithm='oe-declared-conversion-review/1',code={Path(f).name:digest(Path(f).read_bytes()) for f in (__file__,inventory_code,engine.__file__)})

def evaluate(parent,b,q):
    validate(q);p,m=selection(parent,q);s=q['settings'];tech=q['technology'];rows=[]
    dry=dict(zip('CHONS',m['elements'][:5],strict=True),Cl=m['elements'][5],ash=s['ashDryFraction']);near(fsum(dry.values()),1,'Declared dry CHONSCl + ash',1e-10,0)
    provenance=dict(kind='SYNTHETIC',citation=q['source']);products={}
    for name in PRODUCTS[tech]:
        raw=tech=='gasification' and name=='rawGas';elements=engine.SPECIES if raw else engine.ELEMENTS
        products[name]={('speciesKgPerKgWetFeed' if raw else 'elementsKgPerKgWetFeed'):{e:s[name+'_'+e] for e in elements},'chemicalEnergyMjPerKgWetFeed':s[name+'_energy']}
    op=dict(capacityWetKgPerHour=q['capacityTDay']*1000/24,scheduledHoursPerDay=24,availabilityFraction=1,deliveredHeatMjPerKgWetFeed=s['deliveredHeatMjPerKgWetFeed'],auxElectricKwhPerKgWetFeed=s['auxElectricKwhPerKgWetFeed'],source=provenance)
    for y,available,stored in inventory(parent,p,m):
        days=y['days'];requested=available*q['fraction'];processed=min(requested,q['capacityTDay']*days)
        args=dict(feed=dict(requestedWetKgPerDay=requested*1000/days,moistureFraction=m['moisture'],dry=dry,dryLhvMjPerKg=s['dryLhvMjPerKg'],source=provenance),operation=op,products=products,yieldSource=provenance)
        if tech=='gasification':args['agent']={**{k:s[k] for k in AGENT},'source':provenance}
        a=(engine.calculate_pyrolysis if tech=='pyrolysis' else engine.calculate_gasification)(args);scale=days/1000;t=a['throughput'];e=a['energy'];mass=a['mass']
        r=dict(year=y['year'],days=days,availableT=available,requestedT=requested,processedT=processed,capacityBypassT=requested-processed,unselectedT=available-requested,otherResidueT=stored-available,residualOutsideProcessT=stored-processed,feedDryT=processed*(1-m['moisture']),feedWaterT=processed*m['moisture'],agentT=t['agentKgPerDay']*scale,feedChemicalKWh=e['feedChemicalKwhPerDay']*days,deliveredHeatKWh=e['deliveredHeatKwhPerDay']*days,importedElectricKWh=e['importedElectricKwhPerDay']*days,productChemicalKWh=e['productChemicalKwhPerDay']*days,unallocatedLhvKWh=e['unallocatedLhvLedgerKwhPerDay']*days)
        near(t['processedWetKgPerDay']*scale,processed,'conversion throughput',1e-5)
        for name,z in a['products'].items():
            r[name+'T']=z['massKgPerDay']*scale;r[name+'ChemicalKWh']=z['chemicalEnergyKwhPerDay']*days
        for el in engine.ELEMENTS:
            r['input_'+el+'T']=mass['inputElementsKgPerDay'][el]*scale;r['output_'+el+'T']=mass['productElementsKgPerDay'][el]*scale;near(r['input_'+el+'T'],r['output_'+el+'T'],'Element '+el,1e-6)
        near(processed+r['agentT'],fsum(r[n+'T'] for n in PRODUCTS[tech]),'conversion mass',1e-5);near(r['feedChemicalKWh']+r['deliveredHeatKWh'],r['productChemicalKWh']+r['unallocatedLhvKWh'],'conversion chemical-energy ledger',1e-5)
        near(available,processed+r['capacityBypassT']+r['unselectedT'],'exclusive allocation');near(stored,processed+r['residualOutsideProcessT'],'exclusive residual')
        if tech=='gasification':
            g=a['gasification'];r['oxygenT']=g['oxygenKgPerDay']*scale;r['nitrogenT']=g['nitrogenKgPerDay']*scale;r['steamT']=g['steamKgPerDay']*scale
            for sp,v in g['rawGasSpeciesKgPerDay'].items():r['rawGas_'+sp+'T']=v*scale
        rows.append(r)
    need(rows and any(r['processedT']>0 for r in rows),'Selected component has no available feed')
    total={k:fsum(r[k] for r in rows) for k in rows[0] if k not in ('year','days')}
    record=dict(schema='oe-science-conversion/1',source=source(parent,b,q),query=deepcopy(q),result=dict(status='SCREENING',basis='REPRESENTED_DAY_AVERAGE_PRE_DECAY',annual=rows,totals=total,peak={},limitations=LIMITS,scientificAcceptance='NOT_ASSERTED',baselineChanged=False,projectWritten=False))
    record['sha256']=sha(record);need(len(encode(record))<=MAX_PROCESS_RECORD,'Conversion record size');return record

def restore(raw,parent,b):
    r=parse(raw,MAX_PROCESS_RECORD);fields(r,'schema source query result sha256');need(r['schema']=='oe-science-conversion/1' and r['sha256']==sha({k:v for k,v in r.items() if k!='sha256'}),'Conversion record checksum mismatch')
    q=validate(r['query']);reason='Conversion record belongs to a different study, plan or algorithm'
    # An old plan may not exist in the new study. Check identity before resolving
    # plan/material references, while retaining full source and code comparison.
    need(isinstance(r['source'],dict) and r['source'].get('studyBinding')==parent['binding'],reason)
    need(sum(p['id']==q['plan'] for p in parent['plans'])==1,reason)
    need(all(sum(m['id']==route['material'] for m in parent['files']['site.json']['materials'])==1 for route in [q]),reason)
    need(r['source']==source(parent,b,q),reason);return {**q,'acknowledged':False}
