/** An explicit single terminal MRF stream -> AD feed adapter. No routing is
 * written back and no municipal diversion credit is calculated by this model.
 */
import {calculateMrf,type MrfInput} from './mrf.ts';
import {calculateAnaerobicDigestion,type AdFeed,type AdInput} from './anaerobicDigestion.ts';
export type AdMrfDeclaration=Pick<AdFeed,'id'|'volatileFractionOfSolids'|'degradableFractionOfVs'|'conversionFraction'|'substrate'|'source'>&{routeFraction:number};
export type AdMrfInput={process:MrfInput;streamKey:string;declarations:AdMrfDeclaration[];settings:Omit<AdInput,'feeds'>};
function exact(x:unknown,keys:string[]):void{
  if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k)&&!Object.getOwnPropertyDescriptor(x,k)?.get&&!Object.getOwnPropertyDescriptor(x,k)?.set))throw new RangeError('Exact MRF/AD link fields required');
}
export function calculateAdFromMrf(input:AdMrfInput){
  exact(input,['process','streamKey','declarations','settings']);
  if(typeof input.streamKey!=='string'||input.streamKey.length>1024||!input.settings||typeof input.settings!=='object'||Array.isArray(input.settings)||Object.hasOwn(input.settings,'feeds'))throw new RangeError('Explicit stream and settings required');
  const mrf=calculateMrf(input.process),stream=mrf.terminalStreams.find(s=>s.key===input.streamKey);
  if(!stream)throw new RangeError('Unknown MRF terminal stream');
  if(!Array.isArray(input.declarations)||input.declarations.length!==stream.components.length)throw new RangeError('Every selected stream component requires an ordered AD declaration');
  const rows=stream.components.map((row,i)=>{
    const d=input.declarations[i];exact(d,['id','routeFraction','volatileFractionOfSolids','degradableFractionOfVs','conversionFraction','substrate','source']);
    if(d.id!==row.id||typeof d.routeFraction!=='number'||!Number.isFinite(d.routeFraction)||d.routeFraction<0||d.routeFraction>1)throw new RangeError('Component order or route fraction mismatch');
    const {routeFraction,...rest}=d,wetKgPerDay=row.wetMass*1000/mrf.periodDays*routeFraction,solidsKgPerDay=row.dryMass*1000/mrf.periodDays*routeFraction;
    const feed={...rest,wetKgPerDay,totalSolidsFraction:row.wetMass===0?0:Math.min(1,row.dryMass/row.wetMass)};
    return {feed,availableWetKgPerDay:row.wetMass*1000/mrf.periodDays,routedSolidsKgPerDay:solidsKgPerDay,
      routeFraction,availableBiodegradableKgPerDay:row.biodegradableDryMass*1000/mrf.periodDays*routeFraction,
      routedElementKgPerDay:Object.fromEntries(['C','H','O','N','S','P'].map(e=>[e,row.elementMasses[e as keyof typeof row.elementMasses]*1000/mrf.periodDays*routeFraction])) as Record<'C'|'H'|'O'|'N'|'S'|'P',number>};
  });
  const adInput={...input.settings,feeds:rows.map(r=>r.feed)};
  const result=calculateAnaerobicDigestion(adInput);
  const allocations=rows.map((row,i)=>{
    const eligible=result.feeds[i].eligibleVsKgPerDay;
    const enough=(need:number,available:number)=>need<=available+1e-8*Math.max(available,need);
    if(!enough(eligible,row.availableBiodegradableKgPerDay))throw new RangeError('AD eligible VS exceeds declared MRF biodegradable dry inventory: '+row.feed.id);
    for(const e of ['C','H','O','N','S'] as const)if(!enough(eligible*row.feed.substrate[e],row.routedElementKgPerDay[e]))throw new RangeError('AD substrate exceeds routed MRF element inventory: '+row.feed.id+'/'+e);
    const routed=row.feed.wetKgPerDay;
    return {id:row.feed.id,routeFraction:row.routeFraction,availableWetKgPerDay:row.availableWetKgPerDay,routedWetKgPerDay:routed,remainingWetKgPerDay:row.availableWetKgPerDay-routed,routedSolidsKgPerDay:row.routedSolidsKgPerDay,eligibleVsKgPerDay:eligible,routedElementKgPerDay:row.routedElementKgPerDay};
  });
  return {modelId:'mrf-terminal-to-ad-v1',streamKey:stream.key,streamKind:stream.kind,periodDays:mrf.periodDays,allocations,adInput,result,
    warnings:['ONE_EXPLICIT_TERMINAL_STREAM_ONLY','VS_AND_SUBSTRATE_ARE_DECLARED_NOT_INFERRED','BIODEGRADABLE_LEDGER_IS_A_CONSERVATIVE_INVENTORY_CAP_NOT_BMP','NO_AUTOMATIC_WRITEBACK_OR_DIVERSION_CREDIT']};
}
