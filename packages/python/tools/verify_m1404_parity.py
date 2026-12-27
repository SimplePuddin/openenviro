"""Compare the landfill and gas Python SDK with the actual local TS core."""
import argparse
from dataclasses import asdict, is_dataclass, replace
import json
from pathlib import Path
import subprocess
import sys
from openenviro import *
from verify_m1402_parity import compare, camel

NODE_PROGRAM=r'''
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {source,cases}=JSON.parse(readFileSync(0,'utf8'));
const methods={};
for (const name of ['landfillCapacity','landfillGeometry','landfillSizing','landfillPhases','landfillScenario','buswell','landfillGasV2','methaneManagement','energyRecovery','climateImpact','gasScenario']) {
  Object.assign(methods,await import(pathToFileURL(resolve(source,name+'.ts')).href));
}
const results=cases.map(({method,args})=>{
 try { return {ok:true,value:methods[method](...args)}; }
 catch (e) { return {ok:false}; }
});
console.log(JSON.stringify(results));
'''


def ts(value, omit_none=False):
    if is_dataclass(value): value=asdict(value)
    if isinstance(value,dict):
        out={}
        for k,v in value.items():
            if omit_none and v is None: continue
            key=camel(k)
            for a,b in [('Kwh','KWh'),('Mwh','MWh'),('Kw','KW'),('Mj','MJ'),('Tco2e','TCO2e'),('Chon','CHON')]: key=key.replace(a,b)
            out[key]=ts(v,omit_none)
        return out
    if isinstance(value,(list,tuple)): return [ts(v,omit_none) for v in value]
    return value


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--typescript-root',type=Path,default=Path(__file__).resolve().parents[3]/'packages/core/src')
    options=parser.parse_args(); cases=[]; expected=[]
    def add(method,args,fn):
        cases.append(dict(method=method,args=ts(args,True)))
        try: expected.append(dict(ok=True,value=ts(fn())))
        except ValidationError: expected.append(dict(ok=False))
    for mass in (0,.001,100,279775.92,1e6):
        for density in (.5,.8,1.2):
            for cover in (0,.2,1.1):
                p=LandfillCapacityInput(mass,density,cover); add('calculateLandfillCapacity',[p],lambda:calculate_landfill_capacity(p))
    for mass in (0,100,200000):
        inputs=[LandfillCapacityYear(mass*(i+1),.8,.2,2031+i) for i in range(4)]
        for available in (None,100000,1e7):
            opts=dict(reserve_fraction=.2,available_airspace=available)
            add('calculateLandfillCapacitySchedule',[inputs,opts],lambda:calculate_landfill_capacity_schedule(inputs,**opts))
    for g in (LandfillGeometryInput(), LandfillGeometryInput(100,100,20,0,0),LandfillGeometryInput(100,100,25,2,0),LandfillGeometryInput(120,80,20,2,.1)):
        add('calculateLandfillGeometry',[g],lambda:calculate_landfill_geometry(g))
        volume=calculate_landfill_geometry(g)['gross_volume']
        for f in (0,.2,.5,1):
            z=g.height*f
            add('landfillSectionAtHeight',[g,z],lambda:landfill_section_at_height(g,z))
            add('landfillVolumeBelowHeight',[g,z],lambda:landfill_volume_below_height(g,z))
            add('landfillVolumeBetweenHeights',[g,z,g.height],lambda:landfill_volume_between_heights(g,z,g.height))
            add('landfillFillHeight',[g,volume*f],lambda:landfill_fill_height(g,volume*f))
            add('landfillLongitudinalVolume',[g,0,g.base_length*f],lambda:landfill_longitudinal_volume(g,0,g.base_length*f))
            add('landfillPositionAtVolume',[g,volume*f],lambda:landfill_position_at_volume(g,volume*f))
        for lift in (2,3,100): add('calculateLandfillLifts',[g,lift],lambda:calculate_landfill_lifts(g,lift))
        for masses in ([0,0,0,0],[0,100,0,200],[100,200,0,0],[100,200,300,400]):
            annual=[LandfillPhaseYear(2031+i,m*10000) for i,m in enumerate(masses)]; ends=[2032,2034]
            add('calculateLandfillPhases',[g,annual,dict(phase_end_years=ends,target_reserve_fraction=.2)],lambda:calculate_landfill_phases(g,annual,ends,.2))
            plan=calculate_landfill_phases(g,annual,ends,.2); stress=[replace(r,occupied_volume=r.occupied_volume*2) for r in annual]
            add('evaluateLandfillPhaseScenario',[plan,stress],lambda:evaluate_landfill_phase_scenario(plan,stress))
    for duration in (1,3,10,31): add('landfillPhaseEndYears',[2031,2060,duration],lambda:landfill_phase_end_years(2031,2060,duration))
    for mass in (0,1000,1e6,10032251.36096024):
        for slope in (0,3):
            for inc in (0,10):
                p=LandfillSizingInput(mass,20,slope,1.44,.2,.25,inc,1e6); add('calculateLandfillSizing',[p],lambda:calculate_landfill_sizing(p))
    for slope in (0,3):
        p=LandfillSizingInput(1e6,side_slope=slope,max_site_area=1e6)
        add('compareLandfillSizingHeights',[p,[10,20,30]],lambda:compare_landfill_sizing_heights(p,[10,20,30]))
    for m in (0,1,766.37253,1e6):
        for ash in (0,.25,.5,1):
            add('sakaryaLandfillMaterials',[m,ash],lambda:sakarya_landfill_materials(m,ash)); mat=sakarya_landfill_materials(m,ash)
            add('calculateBuswell',[mat],lambda:calculate_buswell(mat))
    for k in (0,.001,.05,.2,1,1000): add('landgemFirstYearFactor',[k],lambda:landgem_first_year_factor(k))
    ref=project_landfill_schedule(base_year=2025,base_population=1123693,annual_population_growth=.016471447950239335,start_year=2031,end_year=2060,base_waste_rate=1.1,recycling_fraction=.3,compost_fraction_of_residual=.5)
    waste=tuple(LandfillGasWasteYear(r.year,r.annual_landfill) for r in ref.rows)
    for w in ((LandfillGasWasteYear(2031,0),),(LandfillGasWasteYear(2031,100),),waste):
        for k in (0,.05,.2):
            for post in (0,5,50):
                args=dict(waste=w,decay_rate=k,methane_potential=100,methane_fraction=.5,end_year=w[-1].year+post)
                add('projectLandfillGas',[args],lambda:project_landfill_gas(**args))
    for q in (0,1,1e6,18e6):
        for collection in (0,.75,1):
            a=MethaneManagementAssumptions(collection_fraction=collection)
            add('calculateMethaneManagement',[q,a,.716],lambda:calculate_methane_management(q,a,.716))
            for cap in (None,0,4000):
                e=EnergyRecoveryAssumptions(installed_capacity_kw=cap)
                add('calculateEnergyRecovery',[q,e],lambda:calculate_energy_recovery(q,e))
                add('calculateIntegratedEnergyRecovery',[q,a,e,.716],lambda:calculate_integrated_energy_recovery(q,a,e,.716))
    gas=project_landfill_gas(waste,.05,100,end_year=2110)['rows']
    for start,end in ((2035,2080),(None,None),(2090,2100)):
        a=MethaneManagementAssumptions(); changes=[MethaneManagementChange(2030,{'collection_fraction':.4}),MethaneManagementChange(2040,{'collection_fraction':.9})]
        args=dict(gas=gas,assumptions=a,collection_start_year=start,collection_end_year=end,changes=changes,methane_density_kg_per_m3=.716)
        add('projectMethaneManagement',[args],lambda:project_methane_management(**args)); m=project_methane_management(**args)['rows']
        for cap in (0,4000,None):
            e=EnergyRecoveryAssumptions(installed_capacity_kw=cap); ea=dict(management=m,assumptions=e,methane_density_kg_per_m3=.716)
            add('projectEnergyRecovery',[ea],lambda:project_energy_recovery(**ea)); er=project_energy_recovery(**ea)['rows']
            ca=dict(energy=er,assumptions=ClimateAssumptions(),annual_overrides=[ClimateAnnualOverride(2061,additional_project_tco2e=100)])
            add('projectClimateImpact',[ca],lambda:project_climate_impact(**ca))
    for q in (0,100,1e6):
        for emitted in (0,.3,1):
            f=ClimateFlows(q,q*emitted,q*.9,50,10,2,3)
            for gwp in (25.3,74.7,27):
                a=ClimateAssumptions(methane_gwp=gwp); add('calculateClimateImpact',[f,a],lambda:calculate_climate_impact(f,a))
    for mode in ('manual','buswell'):
        for w in (waste,(LandfillGasWasteYear(2031,0),),(LandfillGasWasteYear(2031,100),)):
            for cap in (0,4000):
                p=GasScenarioInput(w,potential_mode=mode,energy=EnergyRecoveryAssumptions(installed_capacity_kw=cap))
                add('calculateGasScenario',[p],lambda:calculate_gas_scenario(p))
    # Invalid numerical and structural cases must reject in both languages.
    for inp in (LandfillCapacityInput(-1,.8,.2),LandfillCapacityInput(1,0,.2),LandfillCapacityInput(1,.8,-.2)):
        add('calculateLandfillCapacity',[inp],lambda:calculate_landfill_capacity(inp))
    g=LandfillGeometryInput(10,10,20,3); add('calculateLandfillGeometry',[g],lambda:calculate_landfill_geometry(g))
    for k,f in ((-1,.5),(.05,0),(.05,1.1)):
        args=dict(waste=waste,decay_rate=k,methane_potential=100,methane_fraction=f)
        add('projectLandfillGas',[args],lambda:project_landfill_gas(**args))
    a=MethaneManagementAssumptions(collection_fraction=1.1); add('calculateMethaneManagement',[100,a],lambda:calculate_methane_management(100,a))
    e=EnergyRecoveryAssumptions(electrical_efficiency=.9); add('calculateEnergyRecovery',[100,e],lambda:calculate_energy_recovery(100,e))
    f=ClimateFlows(100,101,90,0,0); a=ClimateAssumptions(); add('calculateClimateImpact',[f,a],lambda:calculate_climate_impact(f,a))
    try:
        result=subprocess.run(['node','--experimental-strip-types','--input-type=module','-e',NODE_PROGRAM],input=json.dumps(dict(source=str(options.typescript_root.resolve()),cases=cases),allow_nan=False),capture_output=True,text=True,encoding='utf-8',timeout=90,check=True)
        actual=json.loads(result.stdout)
        if len(actual)!=len(expected): raise AssertionError('Unexpected result count')
        count=0; rejected=0
        for i,(a,b) in enumerate(zip(expected,actual)):
            path=f'{i+1}:{cases[i]["method"]}'
            if a['ok']!=b['ok']: raise AssertionError(f'{path}: rejection status differs')
            if a['ok']: count+=compare(a['value'],b['value'],path)
            else: rejected+=1
    except (OSError,subprocess.SubprocessError,ValueError,AssertionError) as exc:
        print(f'M14.04 parity failed: {exc}',file=sys.stderr)
        if isinstance(exc,subprocess.CalledProcessError): print(exc.stderr,file=sys.stderr)
        return 1
    print(f'M14.04 parity: {len(cases)} cases, {count} scalar fields matched, {rejected} matching rejections.')
    print('Capacity, geometry, sizing, phases, Buswell, FOD, methane, energy and climate checks completed.')
    return 0

if __name__=='__main__': raise SystemExit(main())
