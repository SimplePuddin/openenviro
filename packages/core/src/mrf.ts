/** Explicit conceptual serial MRF routing. Every material amount is tonnes/period.
 * C/H/O/N/S/P plus uncharacterized dry material form one dry-mass view;
 * biodegradable/remaining dry material form a separate, parallel view.
 * All separation, capacity, time and market assumptions are supplied explicitly.
 */
export { MRF_MODEL_ID, MRF_MODEL_VERSION, MRF_MODEL_FINGERPRINT, MRF_MODEL_SOURCES } from './mrfIdentity.ts';
export const MRF_LIMITS = Object.freeze({components:30,stages:8,productsPerStage:8,periodDays:366,identifierLength:160});
export const MRF_ELEMENTS = ['C','H','O','N','S','P'] as const;
export type MrfElement = typeof MRF_ELEMENTS[number];
export type MrfAmounts = {
  wetMass:number;waterMass:number;dryMass:number;
  elementMasses:Record<MrfElement,number>;
  uncharacterizedDryMass:number;biodegradableDryMass:number;remainingDryMass:number;
};
export type MrfComponent = MrfAmounts & {id:string};
export type MrfAllocation = {componentId:string;fraction:number};
export type MrfProductInput = {id:string;targetComponentIds:readonly string[];allocations:readonly MrfAllocation[]};
export type MrfStageInput = {
  id:string;capacityTonnesPerHour:number;operatingHours:number;availabilityFraction:number;
  products:readonly MrfProductInput[];
  otherOutflow:{id:string;allocations:readonly MrfAllocation[]};
};
export type MrfInput = {periodDays:number;components:readonly MrfComponent[];stages:readonly MrfStageInput[]};
export type MrfStreamKind = 'product'|'other'|'capacity-bypass'|'final-reject';
export type MrfStream = {
  /** Stable opaque machine reference: JSON.stringify([kind,stageId,id]). */
  key:string;kind:MrfStreamKind;stageId:string;id:string;
  components:MrfComponent[];totals:MrfAmounts;
};
export type MrfProductResult = MrfStream & {
  kind:'product';targetComponentIds:string[];
  targetWetMass:number;nonTargetWetMass:number;originalTargetWetMass:number;processedTargetWetMass:number;
  purityFraction:number|null;targetRecoveryFraction:number|null;processedRecoveryFraction:number|null;
};
export type MrfStageResult = {
  id:string;capacityTonnesPerHour:number;operatingHours:number;availabilityFraction:number;
  availableHours:number;capacityWetMass:number;unusedCapacityWetMass:number;
  processedFraction:number|null;capacityUtilizationFraction:number|null;
  feedComponents:MrfComponent[];feedTotals:MrfAmounts;
  processedComponents:MrfComponent[];processedTotals:MrfAmounts;
  products:MrfProductResult[];otherOutflow:MrfStream;capacityBypass:MrfStream;
  rejectComponents:MrfComponent[];rejectTotals:MrfAmounts;
  /** Signed incoming minus all outgoing amounts, for every parallel ledger. */
  balanceErrors:MrfAmounts;componentBalanceErrors:MrfComponent[];
};
export type MrfResult = {
  unit:'tonnes/period';periodDays:number;
  stages:MrfStageResult[];
  /** All declared products/other flows, every stage bypass and final reject, including zero flows. */
  terminalStreams:(MrfStream|MrfProductResult)[];
  totals:{input:MrfAmounts;products:MrfAmounts;otherOutflows:MrfAmounts;capacityBypass:MrfAmounts;
    finalReject:MrfAmounts;output:MrfAmounts;balanceErrors:MrfAmounts};
  componentBalanceErrors:MrfComponent[];productYieldFraction:number|null;warnings:string[];
};
export type MrfPricing = {
  /** Explicit three-uppercase-letter currency label; no currency conversion. */
  currency:string;
  /** Gregorian YYYY-MM-DD price observation/assumption date. */
  priceDate:string;
  source:{kind:'SYNTHETIC'|'ASSUMPTION'|'PUBLISHED'|'MEASURED';citation:string};
  /** Exact global product-ID order; a price applies per wet product tonne. */
  products:readonly {productId:string;marketedFraction:number;pricePerTonne:number}[];
};
export type MrfRevenueInput = {process:MrfInput;pricing:MrfPricing};
export type MrfRevenueResult = {
  unit:'currency/period';massUnit:'tonnes/period';periodDays:number;
  currency:string;priceDate:string;source:MrfPricing['source'];
  products:{productId:string;producedWetMass:number;marketedFraction:number;marketedWetMass:number;
    unmarketedWetMass:number;pricePerTonne:number;potentialRevenue:number}[];
  totals:{producedWetMass:number;marketedWetMass:number;unmarketedWetMass:number;potentialRevenue:number};
  warnings:string[];
};

const AMOUNTS = ['wetMass','waterMass','dryMass','uncharacterizedDryMass','biodegradableDryMass','remainingDryMass'] as const;
const COMPONENT_KEYS = ['id',...AMOUNTS,'elementMasses'];
const ROUNDING = 16 * Number.EPSILON;
const LEDGER_TOLERANCE = 1e-9;

function object(value:unknown, keys:readonly string[], label:string):void {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || ![Object.prototype,null].includes(Object.getPrototypeOf(value))) throw new RangeError(`${label} must be a plain object`);
  const entries = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(entries).length !== keys.length || keys.some(key => !Object.hasOwn(entries,key) || !Object.hasOwn(entries[key],'value'))) {
    throw new RangeError(`${label} requires exactly: ${keys.join(', ')}`);
  }
}
function array(value:unknown, maximum:number, label:string):void {
  if (!Array.isArray(value) || value.length < 1 || value.length > maximum) throw new RangeError(`${label} must contain 1 through ${maximum} entries`);
  const entries = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(entries).length !== value.length + 1) throw new RangeError(`${label} requires dense entries without extra properties`);
  for (let i=0;i<value.length;i++) {
    if (!Object.hasOwn(entries,i) || !Object.hasOwn(entries[i],'value')) throw new RangeError(`${label} cannot contain missing or accessor entries`);
  }
}
function finite(value:number,label:string):number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
  return value === 0 ? 0 : value;
}
function nn(value:number,label:string):number {
  const result = finite(value,label);
  if (result < 0) throw new RangeError(`${label} must be non-negative`);
  return result;
}
function fraction(value:number,label:string):number {
  const result = nn(value,label);
  if (result > 1) throw new RangeError(`${label} must be between 0 and 1`);
  return result;
}
function identifier(value:string):string {
  if (typeof value !== 'string' || !value.trim() || value.length > MRF_LIMITS.identifierLength
    || /[\x00-\x1f\x7f]/.test(value)) throw new RangeError('Identifiers require 1 through 160 nonblank, non-control UTF-16 units');
  return value;
}
function sum(values:readonly number[],label:string):number {
  let result = 0;
  for (const value of values) result = finite(result+value,label);
  return result;
}
function product(a:number,b:number,label:string):number {
  const result = finite(a*b,label);
  if (a !== 0 && b !== 0 && result === 0) throw new RangeError(`${label} is below numerical resolution`);
  return result;
}
function ratio(a:number,b:number,label:string):number|null {
  if (b === 0) return null;
  const result = nn(a/b,label);
  if (a > 0 && result === 0) throw new RangeError(`${label} is below numerical resolution`);
  if (result > 1+ROUNDING) throw new RangeError(`${label} exceeds its material denominator`);
  return Math.min(1,result);
}
function zero():MrfAmounts {
  return {wetMass:0,waterMass:0,dryMass:0,elementMasses:{C:0,H:0,O:0,N:0,S:0,P:0},
    uncharacterizedDryMass:0,biodegradableDryMass:0,remainingDryMass:0};
}
function mapAmounts(value:MrfAmounts,apply:(amount:number,key:string)=>number):MrfAmounts {
  const result = zero();
  for (const key of AMOUNTS) result[key] = apply(value[key],key);
  for (const key of MRF_ELEMENTS) result.elementMasses[key] = apply(value.elementMasses[key],key);
  return result;
}
function combine(values:readonly MrfAmounts[]):MrfAmounts {
  const result = zero();
  for (const key of AMOUNTS) result[key] = sum(values.map(value=>value[key]),key);
  for (const key of MRF_ELEMENTS) result.elementMasses[key] = sum(values.map(value=>value.elementMasses[key]),key);
  return result;
}
function difference(a:MrfAmounts,b:MrfAmounts):MrfAmounts {
  const result = zero();
  for (const key of AMOUNTS) result[key] = finite(a[key]-b[key],key);
  for (const key of MRF_ELEMENTS) result.elementMasses[key] = finite(a.elementMasses[key]-b.elementMasses[key],key);
  return result;
}
function remainder(a:MrfAmounts,b:MrfAmounts):MrfAmounts {
  const raw = difference(a,b);
  for (const key of AMOUNTS) {
    if (raw[key] < -ROUNDING*Math.max(a[key],b[key])) throw new RangeError(`Negative routed remainder: ${key}`);
    raw[key] = Math.max(0,raw[key]);
  }
  for (const key of MRF_ELEMENTS) {
    if (raw.elementMasses[key] < -ROUNDING*Math.max(a.elementMasses[key],b.elementMasses[key])) throw new RangeError(`Negative routed remainder: ${key}`);
    raw.elementMasses[key] = Math.max(0,raw.elementMasses[key]);
  }
  return raw;
}
function component(value:MrfComponent):MrfComponent {
  object(value,COMPONENT_KEYS,'MRF component');
  identifier(value.id); object(value.elementMasses,MRF_ELEMENTS,'Element masses');
  const amounts = mapAmounts(value,(v,key)=>nn(v,key));
  const equal = (actual:number,expected:number,label:string) => {
    if (Math.abs(actual-expected) > LEDGER_TOLERANCE*Math.max(actual,expected)) throw new RangeError(`${label} does not conserve component mass`);
  };
  equal(amounts.wetMass,sum([amounts.waterMass,amounts.dryMass],'Wet partition'),'Water/dry partition');
  equal(amounts.dryMass,sum([...MRF_ELEMENTS.map(key=>amounts.elementMasses[key]),amounts.uncharacterizedDryMass],'Element partition'),'Element/unknown dry partition');
  equal(amounts.dryMass,sum([amounts.biodegradableDryMass,amounts.remainingDryMass],'Biodegradable partition'),'Biodegradable/remaining dry partition');
  return {id:value.id,...amounts};
}
function scale(value:MrfComponent,factor:number):MrfComponent {
  return {id:value.id,...mapAmounts(value,(amount,key)=>product(amount,factor,key))};
}
function allocation(values:readonly MrfAllocation[],ids:readonly string[]):number[] {
  array(values,MRF_LIMITS.components,'Allocations');
  if (values.length !== ids.length) throw new RangeError('Every component requires an explicit allocation');
  return values.map((value,index)=>{
    object(value,['componentId','fraction'],'Allocation');
    if (value.componentId !== ids[index]) throw new RangeError('Allocation component IDs must exactly match feed order');
    return fraction(value.fraction,'Routing fraction');
  });
}
function stream(kind:MrfStreamKind,stageId:string,id:string,components:MrfComponent[]):MrfStream {
  return {key:JSON.stringify([kind,stageId,id]),kind,stageId,id,components,totals:combine(components)};
}
function componentErrors(feed:readonly MrfComponent[],outflows:readonly (readonly MrfComponent[])[]):MrfComponent[] {
  return feed.map((value,index)=>({id:value.id,...difference(value,combine(outflows.map(rows=>rows[index])))}));
}
const PROCESS_WARNINGS = [
  'CONCEPTUAL_EXPLICIT_ROUTING_NOT_EQUIPMENT_PERFORMANCE',
  'CAPACITY_BYPASS_IS_TERMINAL_AND_PROPORTIONAL',
  'ALL_MATERIAL_FIELDS_ROUTE_PROPORTIONALLY_WITHOUT_REACTION',
  'ELEMENTAL_AND_BIODEGRADABILITY_DRY_LEDGERS_ARE_PARALLEL',
  'RECIRCULATION_IS_NOT_SUPPORTED'
];

/** Process an explicit period of fresh feed through serial declared stages.
 * Capacity bypass leaves the facility; only processed reject reaches the next
 * stage. Fractions act on each processed component, not on the full feed.
 * No component, chemical, moisture, efficiency or time assumptions are inferred.
 */
export function calculateMrf(input:MrfInput):MrfResult {
  object(input,['periodDays','components','stages'],'MRF input');
  const periodDays = nn(input.periodDays,'Period days');
  if (periodDays <= 0 || periodDays > MRF_LIMITS.periodDays) throw new RangeError('Period days must be greater than 0 and at most 366');
  array(input.components,MRF_LIMITS.components,'Components'); array(input.stages,MRF_LIMITS.stages,'Stages');
  const original = input.components.map(component), ids = original.map(value=>value.id);
  if (new Set(ids).size !== ids.length) throw new RangeError('Component identifiers must be unique');
  const stageIds = new Set<string>(), productIds = new Set<string>();
  const declarations = input.stages.map(stage=>{
    object(stage,['id','capacityTonnesPerHour','operatingHours','availabilityFraction','products','otherOutflow'],'Stage');
    identifier(stage.id);
    if (stageIds.has(stage.id)) throw new RangeError('Stage identifiers must be unique');
    stageIds.add(stage.id);
    const capacityTonnesPerHour = nn(stage.capacityTonnesPerHour,'Capacity tonnes/hour');
    const operatingHours = nn(stage.operatingHours,'Operating hours');
    if (operatingHours > 24*periodDays) throw new RangeError('Operating hours cannot exceed the period calendar hours');
    const availabilityFraction = fraction(stage.availabilityFraction,'Availability');
    array(stage.products,MRF_LIMITS.productsPerStage,'Products');
    const products = stage.products.map(value=>{
      object(value,['id','targetComponentIds','allocations'],'Product'); identifier(value.id);
      if (productIds.has(value.id)) throw new RangeError('Product identifiers must be unique across the facility');
      productIds.add(value.id); array(value.targetComponentIds,MRF_LIMITS.components,'Product targets');
      const targets = value.targetComponentIds.map(identifier);
      if (new Set(targets).size !== targets.length || targets.some(target=>!ids.includes(target))) throw new RangeError('Product targets must be unique known components');
      return {id:value.id,targetComponentIds:targets,fractions:allocation(value.allocations,ids)};
    });
    object(stage.otherOutflow,['id','allocations'],'Other outflow'); identifier(stage.otherOutflow.id);
    const other = {id:stage.otherOutflow.id,fractions:allocation(stage.otherOutflow.allocations,ids)};
    for (let index=0;index<ids.length;index++) {
      if (sum([...products.map(value=>value.fractions[index]),other.fractions[index]],'Routing total') > 1+ROUNDING) throw new RangeError('Product and other routing fractions cannot exceed one');
    }
    return {id:stage.id,capacityTonnesPerHour,operatingHours,availabilityFraction,products,other};
  });
  const inputTotals = combine(original);
  let current = original;
  const stages:MrfStageResult[] = [], terminalStreams:(MrfStream|MrfProductResult)[] = [];
  for (const stage of declarations) {
    const feedComponents = current, feedTotals = combine(feedComponents);
    const availableHours = product(stage.operatingHours,stage.availabilityFraction,'Available hours');
    const capacityWetMass = product(stage.capacityTonnesPerHour,availableHours,'Period capacity');
    const processedFraction = ratio(Math.min(feedTotals.wetMass,capacityWetMass),feedTotals.wetMass,'Processed fraction');
    const processedComponents = feedComponents.map(value=>scale(value,processedFraction ?? 0));
    const processedTotals = combine(processedComponents);
    const capacityBypass = stream('capacity-bypass',stage.id,'capacity-bypass',feedComponents.map((value,index)=>({id:value.id,...remainder(value,processedComponents[index])})));
    const products = stage.products.map((value):MrfProductResult=>{
      const output = stream('product',stage.id,value.id,processedComponents.map((row,index)=>scale(row,value.fractions[index])));
      const targets = new Set(value.targetComponentIds);
      const targetWetMass = sum(output.components.filter(row=>targets.has(row.id)).map(row=>row.wetMass),'Target product mass');
      const originalTargetWetMass = sum(original.filter(row=>targets.has(row.id)).map(row=>row.wetMass),'Original target mass');
      const processedTargetWetMass = sum(processedComponents.filter(row=>targets.has(row.id)).map(row=>row.wetMass),'Processed target mass');
      return {...output,kind:'product',targetComponentIds:[...value.targetComponentIds],targetWetMass,
        nonTargetWetMass:nn(output.totals.wetMass-targetWetMass,'Non-target product mass'),originalTargetWetMass,processedTargetWetMass,
        purityFraction:ratio(targetWetMass,output.totals.wetMass,'Purity'),
        targetRecoveryFraction:ratio(targetWetMass,originalTargetWetMass,'Fresh-feed target recovery'),
        processedRecoveryFraction:ratio(targetWetMass,processedTargetWetMass,'Processed target recovery')};
    });
    const otherOutflow = stream('other',stage.id,stage.other.id,processedComponents.map((row,index)=>scale(row,stage.other.fractions[index])));
    const rejectComponents = processedComponents.map((value,index)=>({id:value.id,...remainder(value,combine([...products.map(p=>p.components[index]),otherOutflow.components[index]]))}));
    const rejectTotals = combine(rejectComponents);
    const outflows = [...products.map(p=>p.components),otherOutflow.components,capacityBypass.components,rejectComponents];
    stages.push({id:stage.id,capacityTonnesPerHour:stage.capacityTonnesPerHour,operatingHours:stage.operatingHours,
      availabilityFraction:stage.availabilityFraction,availableHours,capacityWetMass,
      unusedCapacityWetMass:Math.max(0,finite(capacityWetMass-processedTotals.wetMass,'Unused capacity')),
      processedFraction,capacityUtilizationFraction:ratio(processedTotals.wetMass,capacityWetMass,'Capacity utilization'),
      feedComponents,feedTotals,processedComponents,processedTotals,products,otherOutflow,capacityBypass,rejectComponents,rejectTotals,
      balanceErrors:difference(feedTotals,combine(outflows.map(combine))),componentBalanceErrors:componentErrors(feedComponents,outflows)});
    terminalStreams.push(...products,otherOutflow,capacityBypass);
    current = rejectComponents;
  }
  const finalReject = stream('final-reject',stages[stages.length-1].id,'final-reject',current);
  terminalStreams.push(finalReject);
  const output = combine(terminalStreams.map(row=>row.totals));
  const products = combine(terminalStreams.filter(row=>row.kind === 'product').map(row=>row.totals));
  return {unit:'tonnes/period',periodDays,stages,terminalStreams,
    totals:{input:inputTotals,products,otherOutflows:combine(stages.map(row=>row.otherOutflow.totals)),
      capacityBypass:combine(stages.map(row=>row.capacityBypass.totals)),finalReject:finalReject.totals,output,
      balanceErrors:difference(inputTotals,output)},
    componentBalanceErrors:componentErrors(original,terminalStreams.map(row=>row.components)),
    productYieldFraction:ratio(products.wetMass,inputTotals.wetMass,'Product yield'),warnings:[...PROCESS_WARNINGS]};
}

function priceDate(value:string):string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError('Price date must be Gregorian YYYY-MM-DD');
  const [year,month,day] = value.split('-').map(Number);
  const leap = year%4 === 0 && (year%100 !== 0 || year%400 === 0);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > [31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1]) throw new RangeError('Price date must be a real Gregorian date');
  return value;
}
/** Potential gross product value, with explicit signed prices per wet tonne.
 * Marketed fractions affect this estimate only, never the physical routing.
 * This is not net profit, an offer, a sale eligibility test or price forecasting.
 */
export function estimateMrfRevenue(input:MrfRevenueInput):MrfRevenueResult {
  object(input,['process','pricing'],'MRF revenue input');
  const process = calculateMrf(input.process), pricing = input.pricing;
  object(pricing,['currency','priceDate','source','products'],'Pricing');
  if (typeof pricing.currency !== 'string' || !/^[A-Z]{3}$/.test(pricing.currency)) throw new RangeError('Currency requires an explicit three-uppercase-letter label');
  priceDate(pricing.priceDate); object(pricing.source,['kind','citation'],'Price source');
  if (!['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'].includes(pricing.source.kind)) throw new RangeError('Price source kind is unsupported');
  if (typeof pricing.source.citation !== 'string' || !pricing.source.citation.trim() || pricing.source.citation.length > 2000
    || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(pricing.source.citation)) throw new RangeError('Price source citation requires 1 through 2000 text units');
  const output = process.terminalStreams.filter(row=>row.kind === 'product');
  array(pricing.products,MRF_LIMITS.stages*MRF_LIMITS.productsPerStage,'Product prices');
  if (pricing.products.length !== output.length) throw new RangeError('Every declared product requires an explicit price and marketed fraction');
  const products = pricing.products.map((value,index)=>{
    object(value,['productId','marketedFraction','pricePerTonne'],'Product price');
    if (value.productId !== output[index].id) throw new RangeError('Price product IDs must exactly match global product order');
    const marketedFraction = fraction(value.marketedFraction,'Marketed fraction'), pricePerTonne = finite(value.pricePerTonne,'Price per wet tonne');
    const producedWetMass = output[index].totals.wetMass;
    const marketedWetMass = product(producedWetMass,marketedFraction,'Marketed wet mass');
    return {productId:value.productId,producedWetMass,marketedFraction,marketedWetMass,
      unmarketedWetMass:nn(producedWetMass-marketedWetMass,'Unmarketed mass'),pricePerTonne,
      potentialRevenue:product(marketedWetMass,pricePerTonne,'Potential product revenue')};
  });
  return {unit:'currency/period',massUnit:'tonnes/period',periodDays:process.periodDays,currency:pricing.currency,
    priceDate:pricing.priceDate,source:{...pricing.source},products,
    totals:{producedWetMass:sum(products.map(p=>p.producedWetMass),'Produced wet mass'),marketedWetMass:sum(products.map(p=>p.marketedWetMass),'Marketed wet mass'),
      unmarketedWetMass:sum(products.map(p=>p.unmarketedWetMass),'Unmarketed wet mass'),potentialRevenue:sum(products.map(p=>p.potentialRevenue),'Potential revenue')},
    warnings:[...PROCESS_WARNINGS,'DECLARED_SIGNED_PRICES_PER_WET_PRODUCT_TONNE','MARKETED_FRACTION_DOES_NOT_REROUTE_UNMARKETED_MATERIAL','GROSS_POTENTIAL_VALUE_EXCLUDES_COSTS_TAXES_AND_MARKET_ELIGIBILITY']};
}
