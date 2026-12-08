/** Canonical values for the concrete existing controls; no calculated defaults. */
import {parseCanonicalEngineeringNumber} from '../../../packages/core/src/localizedNumber.ts'
import type {OperationsFleetSettings,OperationsCompostSettings} from '../../../packages/core/src/operationsProject'
import type {FleetEconomicsInput,VehicleEconomics} from '../../../packages/core/src/fleetEconomics'
import type {MaterialProperties,RecipeChoice} from '../../../packages/core/src/compostScenario'
import type {WindrowGeometryInput} from '../../../packages/core/src/windrowGeometry'
export type FleetZoneDraft={id:number;name:string;share:string;collectionKm:string;transferKm:string}
export type FleetOperatingDraft={shift:string;offRoute:string;hcsPayload:string;scsVolume:string;scsPayload:string;transferPayload:string}
export type EconomicsRaw={days:string;fuelPrice:string;factor:string;drafts:Record<'hcs'|'scs'|'transfer',Record<keyof VehicleEconomics,string>>}
export type CompostPropertiesDraft=Record<keyof MaterialProperties,string>
export type CompostFeedDraft={id:number;share:string;properties:CompostPropertiesDraft}
export type CompostRaw={feedMass:string;feed:CompostFeedDraft[];amendment:CompostPropertiesDraft;mode:RecipeChoice['mode'];targetMoisture:string;targetCN:string;manualAmendment:string;manualWater:string;air:{oxygen:string;density:string;factor:string;hours:string};geometry:Record<keyof WindrowGeometryInput,string>;process:{density:string;active:string;curing:string;reduction:string;support:string;loss:string;productMoisture:string}}
const raw=(v:number)=>{if(!Number.isFinite(v))throw new RangeError('An explicit finite operating setting is required.');return String(v)}
const pct=(v:number)=>raw(v*100)
const finite=(s:string)=>{const v=parseCanonicalEngineeringNumber(s);if(!Number.isFinite(v))throw new RangeError('Complete the finite operating inputs.');return v}
const number=(s:string)=>{const v=finite(s);if(v<0)throw new RangeError('Complete the non-negative operating inputs.');return v}
const fraction=(s:string)=>{const v=number(s)/100;if(v>1)throw new RangeError('Invalid operating fraction.');return v}
const propertyKeys=['moistureFraction','carbonFraction','nitrogenFraction','hydrogenFraction','oxygenFraction','oxidationFraction'] as const
const properties=(p:CompostPropertiesDraft):MaterialProperties=>({name:p.name,...Object.fromEntries(propertyKeys.map(k=>[k,fraction(p[k])]))}) as MaterialProperties
const propertyDraft=(p:MaterialProperties):CompostPropertiesDraft=>({name:p.name,...Object.fromEntries(propertyKeys.map(k=>[k,pct(p[k])]))}) as CompostPropertiesDraft
export function fleetSettingsDraft(value:OperationsFleetSettings){
 const a=value.assumptions
 if(a.hcs.shiftHours!==a.scs.shiftHours||a.hcs.shiftHours!==a.transfer.shiftHours||a.hcs.offRouteFraction!==a.scs.offRouteFraction||a.hcs.offRouteFraction!==a.transfer.offRouteFraction)throw new RangeError('Fleet shared controls cannot represent differing shifts.')
 const operating:FleetOperatingDraft={shift:raw(a.hcs.shiftHours),offRoute:pct(a.hcs.offRouteFraction),hcsPayload:raw(a.hcs.nominalPayload),scsVolume:raw(a.scs.vehicleVolume),scsPayload:raw(a.scs.maxPayload),transferPayload:raw(a.transfer.nominalPayload)}
 const zones:FleetZoneDraft[]=value.zones.map((z,i)=>({id:i+1,name:z.name,share:pct(z.share),collectionKm:raw(z.collectionKm),transferKm:z.transferKm===null?'':raw(z.transferKm)}))
 return {operating,zones,origin:value.basis}
}
export function economicsSettingsDraft(value:FleetEconomicsInput):EconomicsRaw{
 const vehicle=(v:VehicleEconomics)=>Object.fromEntries(Object.entries(v).map(([k,n])=>[k,raw(n)])) as EconomicsRaw['drafts']['hcs']
 return {days:raw(value.operatingDays),fuelPrice:raw(value.fuelPricePerLitre),factor:raw(value.co2KgPerLitre),drafts:{hcs:vehicle(value.hcs),scs:vehicle(value.scs),transfer:vehicle(value.transfer)}}
}
export function compostSettingsFromDraft(d:CompostRaw):OperationsCompostSettings{
 const recipe:RecipeChoice=d.mode==='manual'?{mode:d.mode,amendmentMass:number(d.manualAmendment),waterMass:number(d.manualWater)}:d.mode==='moisture'?{mode:d.mode,targetMoisture:fraction(d.targetMoisture)}:d.mode==='cn'?{mode:d.mode,targetCN:number(d.targetCN)}:{mode:d.mode,targetMoisture:fraction(d.targetMoisture),targetCN:number(d.targetCN)}
 return {feed:d.feed.map(r=>({share:fraction(r.share),material:properties(r.properties)})),amendment:properties(d.amendment),recipe,
  // Existing aeration/facility stages validate physical bounds only when a
  // feasible recipe supplies them. Persist finite inactive values faithfully.
  air:{oxygenMassFraction:finite(d.air.oxygen)/100,airDensity:finite(d.air.density),airFactor:finite(d.air.factor),deliveryHours:finite(d.air.hours)},
  geometry:Object.fromEntries(Object.entries(d.geometry).map(([k,v])=>[k,number(v)])) as WindrowGeometryInput,
  process:{bulkDensity:number(d.process.density),activeDays:finite(d.process.active),curingDays:finite(d.process.curing),volumeReductionFraction:finite(d.process.reduction)/100,supportAreaFraction:finite(d.process.support)/100,drySolidsLossFraction:finite(d.process.loss)/100,productMoistureFraction:finite(d.process.productMoisture)/100}}
}
export function compostSettingsDraft(before:CompostRaw,value:OperationsCompostSettings):CompostRaw{
 const next=structuredClone(before),r=value.recipe,p=value.process
 next.feed=value.feed.map((f,i)=>({id:i,share:pct(f.share),properties:propertyDraft(f.material)}));next.amendment=propertyDraft(value.amendment);next.mode=r.mode
 if(r.mode==='manual'){next.manualAmendment=raw(r.amendmentMass);next.manualWater=raw(r.waterMass)}else{if(r.mode!=='cn')next.targetMoisture=pct(r.targetMoisture);if(r.mode!=='moisture')next.targetCN=raw(r.targetCN)}
 next.air={oxygen:pct(value.air.oxygenMassFraction),density:raw(value.air.airDensity),factor:raw(value.air.airFactor),hours:raw(value.air.deliveryHours)}
 next.geometry=Object.fromEntries(Object.entries(value.geometry).map(([k,v])=>[k,raw(v)])) as CompostRaw['geometry']
 next.process={density:raw(p.bulkDensity),active:raw(p.activeDays),curing:raw(p.curingDays),reduction:pct(p.volumeReductionFraction),support:pct(p.supportAreaFraction),loss:pct(p.drySolidsLossFraction),productMoisture:pct(p.productMoistureFraction)}
 return next
}
