/** Three unchanged scientific solvers, with explicit wet/dry and parallel-view boundaries. */
import {characterizeWaste,type WasteComponent} from './wasteCharacterization.ts';
import {analyzeElementalComposition,ELEMENTS,type Element,type ElementFractions} from './elementalComposition.ts';
import {analyzeBiodegradability} from './biodegradability.ts';
import {parseMaterialLoad,resolveMaterialLoad,type MaterialLoad,type MaterialLoadSources,type MaterialLoadStream} from './materialLoad.ts';
import {materialFail,materialFinite,materialFiniteResult,materialName,materialObject,materialRows} from './materialValidation.ts';
export {ELEMENTS};export type {Element,ElementFractions};
export const MATERIAL_MAX_COMPONENTS=30;
export type MaterialPhysicalSettings={load:MaterialLoad;components:WasteComponent[]};
export type MaterialElementalSettings={reference:Element;components:{name:string;fractions:ElementFractions}[]};
export type MaterialBiodegradabilitySettings={components:{name:string;biodegradableFraction:number}[]};
export type MaterialSettings={physical:MaterialPhysicalSettings;elemental:MaterialElementalSettings;biodegradability:MaterialBiodegradabilitySettings};
export function parseMaterialPhysical(value:unknown):MaterialPhysicalSettings{
 const r=materialObject(value,['load','components'],'Physical settings');return {load:parseMaterialLoad(r.load),components:materialRows(r.components,MATERIAL_MAX_COMPONENTS,'Physical components').map(v=>{const c=materialObject(v,['name','fraction','moistureFraction'],'Physical component');return {name:materialName(c.name),fraction:materialFinite(c.fraction,'Wet composition fraction'),moistureFraction:materialFinite(c.moistureFraction,'Wet moisture fraction')};})};
}
export function parseMaterialElemental(value:unknown):MaterialElementalSettings{
 const r=materialObject(value,['reference','components'],'Elemental settings');if(!ELEMENTS.includes(r.reference as Element))return materialFail('Invalid reference element');
 return {reference:r.reference as Element,components:materialRows(r.components,MATERIAL_MAX_COMPONENTS,'Elemental components').map(v=>{const c=materialObject(v,['name','fractions'],'Elemental component'),f=materialObject(c.fractions,ELEMENTS,'Six dry element fractions');return {name:materialName(c.name),fractions:Object.fromEntries(ELEMENTS.map(e=>[e,materialFinite(f[e],e+' dry fraction')])) as ElementFractions};})};
}
export function parseMaterialBiodegradability(value:unknown):MaterialBiodegradabilitySettings{
 const r=materialObject(value,['components'],'Biodegradability settings');return {components:materialRows(r.components,MATERIAL_MAX_COMPONENTS,'Biodegradability components').map(v=>{const c=materialObject(v,['name','biodegradableFraction'],'Biodegradability component');return {name:materialName(c.name),biodegradableFraction:materialFinite(c.biodegradableFraction,'Biodegradable dry fraction')};})};
}
export function parseMaterialSettings(value:unknown):MaterialSettings{
 const r=materialObject(value,['physical','elemental','biodegradability'],'Material settings'),physical=parseMaterialPhysical(r.physical),elemental=parseMaterialElemental(r.elemental),biodegradability=parseMaterialBiodegradability(r.biodegradability);
 for(const rows of [elemental.components,biodegradability.components])if(rows.length!==physical.components.length||rows.some((row,i)=>row.name!==physical.components[i].name))return materialFail('Exact ordered component-name correspondence is required');
 return {physical,elemental,biodegradability};
}
export type MaterialStage='physical'|'elemental'|'biodegradability';
export type MaterialSource={stream:MaterialLoadStream;share:number;availableWetMass:number;effectiveWetMass:number;unit:'t/day'};
export type MaterialStream={name:string;source:MaterialLoadStream;scope:'selected-material';unit:'t/day';wetMass:number;waterMass:number;dryMass:number;elementMasses:ElementFractions;uncharacterizedDryMass:number;biodegradableDryMass:number;remainingDryMass:number};
export type MaterialCharacterizationResult={source:MaterialSource;physical:ReturnType<typeof characterizeWaste>;elemental:ReturnType<typeof analyzeElementalComposition>;biodegradability:ReturnType<typeof analyzeBiodegradability>;streams:MaterialStream[];warnings:string[]};
export type MaterialCharacterizationReplay={status:'READY'|'INVALID';issues:{section:MaterialStage;code:'CALCULATION'}[];result:MaterialCharacterizationResult|null};
export function replayMaterialCharacterization(value:MaterialSettings,sources:MaterialLoadSources):MaterialCharacterizationReplay{
 const d=parseMaterialSettings(value),blocked=(section:MaterialStage):MaterialCharacterizationReplay=>({status:'INVALID',issues:[{section,code:'CALCULATION'}],result:null});
 let source:MaterialSource,physical:MaterialCharacterizationResult['physical'],elemental:MaterialCharacterizationResult['elemental'],biodegradability:MaterialCharacterizationResult['biodegradability'];
 try{const availableWetMass=resolveMaterialLoad({...d.physical.load,share:1},sources),effectiveWetMass=resolveMaterialLoad(d.physical.load,sources);source={stream:d.physical.load.stream,share:d.physical.load.share,availableWetMass,effectiveWetMass,unit:'t/day'};physical=characterizeWaste(effectiveWetMass,d.physical.components);materialFiniteResult(physical);}catch{return blocked('physical');}
 try{elemental=analyzeElementalComposition(d.elemental.components.map((r,i)=>({...r,dryMass:physical.components[i].dryMass})),d.elemental.reference);materialFiniteResult(elemental);}catch{return blocked('elemental');}
 try{biodegradability=analyzeBiodegradability(d.biodegradability.components.map((r,i)=>({...r,dryMass:physical.components[i].dryMass})));materialFiniteResult(biodegradability);}catch{return blocked('biodegradability');}
 const streams:MaterialStream[]=physical.components.map((r,i)=>({name:r.name,source:source.stream,scope:'selected-material',unit:'t/day',wetMass:r.wetMass,waterMass:r.waterMass,dryMass:r.dryMass,elementMasses:{...elemental.components[i].elementMasses},uncharacterizedDryMass:elemental.components[i].uncharacterizedDryMass,biodegradableDryMass:biodegradability.components[i].biodegradableDryMass,remainingDryMass:biodegradability.components[i].remainingDryMass}));
 const warnings=['SELECTED_COMPOSITION_NOT_DOWNSTREAM_ROUTING','ELEMENTAL_AND_BIODEGRADABLE_ARE_PARALLEL_DRY_MASS_VIEWS','BIODEGRADABILITY_IS_NOT_KINETICS_OR_METHANE_YIELD','CHARACTERIZATION_NOT_APPLIED_TO_GAS_OR_COMPOST'];
 if(elemental.uncharacterizedDryMass>0)warnings.push('UNCHARACTERIZED_DRY_MASS_RETAINED');if(elemental.moleRatios===null)warnings.push('REFERENCE_ELEMENT_ABSENT');if(elemental.carbonNitrogenRatio===null)warnings.push('NITROGEN_ABSENT');if(source.effectiveWetMass===0)warnings.push('ZERO_SELECTED_MATERIAL_LOAD');if(source.stream==='fleet.transferLoad')warnings.push('MATERIAL_SERVICE_LOAD_OVERLAPS_MUNICIPAL_MASS');
 return {status:'READY',issues:[],result:{source,physical,elemental,biodegradability,streams,warnings}};
}
