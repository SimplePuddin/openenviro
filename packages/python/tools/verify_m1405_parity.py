"""Compare integrated Python city scenarios with the actual web reference engine.

The web comparison engine owns the 16 shared indicators, and the individual
TS engines own the supplementary fleet, compost and landfill phase results.
This check uses Node and the previous parity helpers, not a second equation set.
"""
import argparse
from dataclasses import replace
import json
from pathlib import Path
import subprocess
import sys
from openenviro import CityScenario, CityEngineeringSettings
from verify_m1402_parity import compare, js
from verify_m1404_parity import ts

NODE_PROGRAM=r'''
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {source,cases,settings}=JSON.parse(readFileSync(0,'utf8'));
const load=name=>import(pathToFileURL(resolve(source,name+'.ts')).href);
const {sakaryaCityScenario,parseCityScenario}=await load('cityScenario');
const {evaluateComparisonScenario}=await load('scenarioComparison');
const {exportCityScenario,saveCityScenario,emptyScenarioLibrary,encodeScenarioLibrary}=await load('scenarioLibrary');
const {calculateHCS}=await load('hcs');
const {calculateSCS}=await load('scs');
const {calculateTransfer}=await load('transfer');
const {calculateCompostMix,sakaryaCompostFeed}=await load('compostMix');
const {solveMoistureTarget}=await load('compostConditioning');
const {calculateCompostAeration,sakaryaAerobicMaterials}=await load('compostAeration');
const {calculateCompostFacility}=await load('compostFacility');
const {calculateLandfillPhases,landfillPhaseEndYears}=await load('landfillPhases');
const ref=sakaryaCityScenario();
const raw=exportCityScenario(ref);
const library=encodeScenarioLibrary(saveCityScenario(emptyScenarioLibrary(),ref,'saved-1','Reference','2026-12-05T00:00:00.000Z'));
const values=cases.map(input=>{
  const r=evaluateComparisonScenario(parseCityScenario(input));
  const d=r.city.design; const f=d.dailyCompostFeed;
  const feed=sakaryaCompostFeed(f);
  const mix=calculateCompostMix(feed);
  const condition=solveMoistureTarget(feed,{name:'Wood chips',moistureFraction:.2,carbonFraction:.495,nitrogenFraction:.002},.55);
  const facility=condition.feasible||f===0?calculateCompostFacility({...settings.compostFacility,conditionedWetMass:condition.feasible?condition.mix.totalWetMass:0,initialMoistureFraction:condition.feasible?condition.mix.moistureFraction:.55}):null;
  const aeration=condition.feasible||f===0?calculateCompostAeration(sakaryaAerobicMaterials(f,condition.feasible?condition.amendmentMass:0),settings.aeration):null;
  const phaseEnds=landfillPhaseEndYears(r.city.schedule.startYear,r.city.schedule.endYear,10);
  const phases=calculateLandfillPhases(r.geometryInput??settings.geometry,r.capacity.rows,{phaseEndYears:phaseEnds,targetReserveFraction:.2});
  return {scenario:r.scenario,metrics:r.metrics,schedule:r.city.schedule,capacity:r.capacity,geometry:r.geometry,gas:r.gas,
    collectionStartYear:r.collectionStartYear,collectionEndYear:r.collectionEndYear,gasEndYear:r.gasEndYear,
    hcs:calculateHCS({...settings.hcs,dailyWaste:d.dailyGenerated}),scs:calculateSCS({...settings.scs,dailyWaste:d.dailyGenerated}),
    transfer:calculateTransfer({...settings.transfer,dailyWaste:d.dailyLandfill}),mix,condition,facility,aeration,phases};
});
console.log(JSON.stringify({raw,library,values}));
'''


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--typescript-root',type=Path,default=Path(__file__).resolve().parents[3]/'packages/core/src')
    args=parser.parse_args(); ref=CityScenario.sakarya_reference(); a=CityEngineeringSettings(); cases=[]
    def add(design_year=None, **patch):
        p=replace(ref.projection,**patch); cases.append(replace(ref,projection=p,design_year=p.end_year if design_year is None else design_year))
    for recycling in (0,.3,.6,1):
        for compost in (0,.5,.7,1): add(recycling_fraction=recycling,compost_fraction_of_residual=compost)
    for patch in (dict(base_population=0),dict(base_waste_rate=0),dict(compost_reject_fraction=.1),dict(compost_reject_fraction=1),dict(days_in_year=300),dict(days_in_year=366),dict(annual_population_growth=-.02),dict(annual_waste_rate_growth=.03),dict(start_year=2025,end_year=2025),dict(start_year=2040,end_year=2050),dict(base_year=9990,start_year=9995,end_year=9998)):
        add(**patch)
    add(design_year=2031); add(design_year=2045)
    settings=js(dict(hcs=a.hcs,scs=a.scs,transfer=a.transfer,compost_facility=a.compost_facility,aeration=a.aeration,geometry=a.geometry)); settings['compostFacility'].pop('curingGeometry',None)
    try:
        output=subprocess.run(['node','--experimental-strip-types','--input-type=module','-e',NODE_PROGRAM],input=json.dumps(dict(source=str(args.typescript_root.resolve()),cases=[s.to_dict() for s in cases],settings=settings),allow_nan=False),capture_output=True,text=True,encoding='utf-8',timeout=120,check=True)
        actual=json.loads(output.stdout)
        assert len(actual['values'])==len(cases),'Unexpected case count'
        fields=compare(ref.to_dict(),CityScenario.from_json(actual['raw']).to_dict(),'web export roundtrip')
        fields+=compare(ref.to_dict(),CityScenario.from_library_json(actual['library'],'saved-1').to_dict(),'web library import')
        for i,(s,v) in enumerate(zip(cases,actual['values'])):
            r=s.simulate(); c=r.compost
            condition={k:v for k,v in js(c.conditioning).items() if v is not None}
            aeration=js(c.aeration)
            if aeration is not None: aeration['oxidizedCHONMass']=aeration.pop('oxidizedChonMass')
            expected=dict(scenario=s.to_dict(),metrics=r.metrics,schedule=js(r.schedule),capacity=ts(r.landfill.capacity),geometry=ts(r.landfill.geometry),gas=ts(r.gas_scenario),
                collectionStartYear=r.collection_start_year,collectionEndYear=r.collection_end_year,gasEndYear=r.gas_end_year,
                hcs=js(r.fleet.hcs),scs=js(r.fleet.scs),transfer=js(r.fleet.transfer),mix=js(c.raw_mix),condition=condition,facility=js(c.facility),aeration=aeration,phases=ts(r.landfill.phases))
            fields+=compare(expected,v,f'city {i+1}')
    except (OSError,subprocess.SubprocessError,ValueError,AssertionError) as exc:
        print(f'M14.05 parity failed: {exc}',file=sys.stderr)
        if isinstance(exc,subprocess.CalledProcessError): print(exc.stderr,file=sys.stderr)
        return 1
    print(f'M14.05 parity: {len(cases)} integrated scenarios, {fields} scalar fields matched.')
    print('Web scenario and library JSON imports, 16 indicators, annual schedules, fleet, compost, capacity, phases and gas results checked.')
    return 0

if __name__=='__main__': raise SystemExit(main())
