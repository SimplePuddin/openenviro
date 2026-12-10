/** Declared-yield thermochemical screening, not a reactor or emissions model. */
export const THERMAL_ELEMENTS=['C','H','O','N','S','Cl','ash'] as const;
export const GAS_SPECIES=['CO','H2','CO2','CH4','N2','H2O','H2S','NH3','HCl','O2'] as const;
export type Elements=Record<typeof THERMAL_ELEMENTS[number],number>;
export type GasSpecies=Record<typeof GAS_SPECIES[number],number>;
export type ThermalSource={kind:'SYNTHETIC'|'ASSUMPTION'|'PUBLISHED'|'MEASURED';citation:string};
export type ThermalFeed={requestedWetKgPerDay:number;moistureFraction:number;dry:Elements;dryLhvMjPerKg:number;source:ThermalSource};
export type ThermalOperation={capacityWetKgPerHour:number;scheduledHoursPerDay:number;availabilityFraction:number;deliveredHeatMjPerKgWetFeed:number;auxElectricKwhPerKgWetFeed:number;source:ThermalSource};
/** Both declarations are per kg of processed wet waste, NOT per kg of product. */
export type DeclaredProduct={elementsKgPerKgWetFeed:Elements;chemicalEnergyMjPerKgWetFeed:number};
export type PyrolysisInput={feed:ThermalFeed;operation:ThermalOperation;products:{char:DeclaredProduct;organicCondensate:DeclaredProduct;noncondensableGas:DeclaredProduct;aqueous:DeclaredProduct};yieldSource:ThermalSource};
export type GasificationInput={feed:ThermalFeed;operation:ThermalOperation;agent:{oxygenKgPerKgWetFeed:number;nitrogenKgPerKgWetFeed:number;steamKgPerKgWetFeed:number;source:ThermalSource};products:{solidResidue:DeclaredProduct;tar:DeclaredProduct;aqueous:DeclaredProduct;rawGas:{speciesKgPerKgWetFeed:GasSpecies;chemicalEnergyMjPerKgWetFeed:number}};yieldSource:ThermalSource};
const A={C:12.01,H:1.008,O:16,N:14.01,S:32.06,Cl:35.45,ash:0};
const atoms:Record<keyof GasSpecies,Partial<Elements>>={CO:{C:1,O:1},H2:{H:2},CO2:{C:1,O:2},CH4:{C:1,H:4},N2:{N:2},H2O:{H:2,O:1},H2S:{H:2,S:1},NH3:{N:1,H:3},HCl:{H:1,Cl:1},O2:{O:2}};
function exact(x:unknown,keys:readonly string[],label:string):void{
 if(x===null||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k)&&'value' in Object.getOwnPropertyDescriptor(x,k)!))throw new RangeError(label+': exact data fields required');
}
function n(x:unknown,max:number,label:string):number{if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>max||(x!==0&&x<1e-12))throw new RangeError(label+': outside bounds');return x===0?0:x;}
function source(x:ThermalSource){exact(x,['kind','citation'],'source');if(!['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'].includes(x.kind)||typeof x.citation!=='string'||!x.citation.trim()||x.citation.length>2000||/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(x.citation))throw new RangeError('invalid source declaration');}
function elements(fn:(e:keyof Elements)=>number):Elements{return Object.fromEntries(THERMAL_ELEMENTS.map(e=>[e,fn(e)])) as Elements;}
const sum=(x:readonly number[])=>x.reduce((a,b)=>a+b,0);
const total=(x:Elements)=>sum(THERMAL_ELEMENTS.map(e=>x[e]));
const ratio=(a:number,b:number)=>b===0?null:a/b;
function checkClose(a:number,b:number,label:string){if(Math.abs(a-b)>1e-10*Math.max(1,Math.abs(a),Math.abs(b)))throw new RangeError(label+': conservation mismatch');}
const waterH=2*A.H/(2*A.H+A.O);
function prepare(feed:ThermalFeed,op:ThermalOperation,yields:ThermalSource){
 exact(feed,['requestedWetKgPerDay','moistureFraction','dry','dryLhvMjPerKg','source'],'feed');source(feed.source);source(yields);
 n(feed.requestedWetKgPerDay,1e9,'requested feed');n(feed.moistureFraction,1,'moisture');n(feed.dryLhvMjPerKg,150,'feed dry LHV');exact(feed.dry,THERMAL_ELEMENTS,'dry elements');for(const e of THERMAL_ELEMENTS)n(feed.dry[e],1,e);checkClose(total(feed.dry),1,'dry fractions');
 if(feed.dry.C+feed.dry.H+feed.dry.S===0&&feed.dryLhvMjPerKg!==0)throw new RangeError('inert dry feed energy');
 exact(op,['capacityWetKgPerHour','scheduledHoursPerDay','availabilityFraction','deliveredHeatMjPerKgWetFeed','auxElectricKwhPerKgWetFeed','source'],'operation');source(op.source);
 n(op.capacityWetKgPerHour,1e9,'capacity');n(op.scheduledHoursPerDay,24,'hours');n(op.availabilityFraction,1,'availability');n(op.deliveredHeatMjPerKgWetFeed,150,'delivered heat');n(op.auxElectricKwhPerKgWetFeed,100,'electricity');
 const capacity=op.capacityWetKgPerHour*op.scheduledHoursPerDay*op.availabilityFraction,processed=Math.min(feed.requestedWetKgPerDay,capacity),dry=1-feed.moistureFraction;
 const inventory=elements(e=>feed.dry[e]*dry+(e==='H'?feed.moistureFraction*waterH:e==='O'?feed.moistureFraction*(1-waterH):0));
 return {capacity,processed,dry,inventory,feedChemical:feed.dryLhvMjPerKg*dry};
}
function product(p:DeclaredProduct,label:string){
 exact(p,['elementsKgPerKgWetFeed','chemicalEnergyMjPerKgWetFeed'],label);exact(p.elementsKgPerKgWetFeed,THERMAL_ELEMENTS,label+' elements');const el=elements(e=>n(p.elementsKgPerKgWetFeed[e],100,label+' '+e));const energy=n(p.chemicalEnergyMjPerKgWetFeed,300,label+' energy');
 if(energy>0&&(total(el)===0||el.C+el.H+el.S===0))throw new RangeError(label+': positive energy without combustible elements');
 return {el,energy};
}
function ledger(technology:'PYROLYSIS'|'GASIFICATION',feed:ThermalFeed,op:ThermalOperation,base:ReturnType<typeof prepare>,inventory:Elements,products:Record<string,ReturnType<typeof product>>,agentKgPerKg:number){
 const p=base.processed,output=elements(e=>sum(Object.values(products).map(x=>x.el[e])));for(const e of THERMAL_ELEMENTS){if(Math.abs(inventory[e]-output[e])>1e-10*Math.max(inventory[e],output[e]))throw new RangeError(e+': elemental conservation mismatch');}
 checkClose(1+agentKgPerKg,total(output),'total mass');const productEnergy=sum(Object.values(products).map(x=>x.energy));const available=base.feedChemical+op.deliveredHeatMjPerKgWetFeed;
 if(productEnergy>available+1e-10*Math.max(1,available,productEnergy))throw new RangeError('declared product chemical energy exceeds feed plus delivered heat');
 const dailyProducts=Object.fromEntries(Object.entries(products).map(([k,v])=>[k,{massKgPerDay:total(v.el)*p,elementsKgPerDay:elements(e=>v.el[e]*p),chemicalEnergyKwhPerDay:v.energy*p/3.6}]));
 return {technology,scope:'DECLARED_YIELD_SCREENING' as const,throughput:{requestedWetKgPerDay:feed.requestedWetKgPerDay,capacityWetKgPerDay:base.capacity,processedWetKgPerDay:p,bypassWetKgPerDay:feed.requestedWetKgPerDay-p,dryFeedKgPerDay:p*base.dry,feedWaterKgPerDay:p*feed.moistureFraction,agentKgPerDay:p*agentKgPerKg},mass:{inputKgPerDay:total(inventory)*p,productKgPerDay:total(output)*p,inputElementsKgPerDay:elements(e=>inventory[e]*p),productElementsKgPerDay:elements(e=>output[e]*p),elementResidualKgPerDay:elements(e=>(inventory[e]-output[e])*p),residualKgPerDay:(total(inventory)-total(output))*p},products:dailyProducts,energy:{feedChemicalKwhPerDay:base.feedChemical*p/3.6,deliveredHeatKwhPerDay:op.deliveredHeatMjPerKgWetFeed*p/3.6,importedElectricKwhPerDay:op.auxElectricKwhPerKgWetFeed*p,productChemicalKwhPerDay:productEnergy*p/3.6,unallocatedLhvLedgerKwhPerDay:(available-productEnergy)*p/3.6,productToFeedChemicalRatio:ratio(productEnergy*p,base.feedChemical*p)},carbonToProductsFraction:p===0||inventory.C===0?null:Object.fromEntries(Object.entries(products).map(([k,v])=>[k,v.el.C/inventory.C]))};
}
/** Indirect pyrolysis: no added oxygen, steam, or carrier gas in this boundary. */
export function calculatePyrolysis(i:PyrolysisInput){
 exact(i,['feed','operation','products','yieldSource'],'pyrolysis');const base=prepare(i.feed,i.operation,i.yieldSource);
 exact(i.products,['char','organicCondensate','noncondensableGas','aqueous'],'pyrolysis products');
 const products={char:product(i.products.char,'char'),organicCondensate:product(i.products.organicCondensate,'organic condensate'),noncondensableGas:product(i.products.noncondensableGas,'noncondensable gas'),aqueous:product(i.products.aqueous,'aqueous')};
 return ledger('PYROLYSIS',i.feed,i.operation,base,base.inventory,products,0);
}
/** Gasification: added agent plus explicitly declared gas species (no equilibrium solver). */
export function calculateGasification(i:GasificationInput){
 exact(i,['feed','operation','agent','products','yieldSource'],'gasification');const base=prepare(i.feed,i.operation,i.yieldSource);exact(i.agent,['oxygenKgPerKgWetFeed','nitrogenKgPerKgWetFeed','steamKgPerKgWetFeed','source'],'gasifying agent');source(i.agent.source);
 const o=n(i.agent.oxygenKgPerKgWetFeed,20,'agent oxygen'),nitrogen=n(i.agent.nitrogenKgPerKgWetFeed,80,'agent nitrogen'),steam=n(i.agent.steamKgPerKgWetFeed,20,'agent steam');
 if(o+steam===0||base.inventory.C===0)throw new RangeError('gasification requires carbon feed and declared oxygen and/or steam');
 const d=i.feed.dry,h=d.H/A.H-d.Cl/A.Cl;
 if(h< -1e-12)throw new RangeError('oxidation reference lacks hydrogen for HCl');
 const demand=base.dry*(d.C/A.C+Math.max(0,h)/4+d.S/A.S-d.O/(2*A.O))*2*A.O;
 if(demand<=0||o>=demand)throw new RangeError('gasification screening requires substoichiometric added oxygen');
 const inventory=elements(e=>base.inventory[e]+(e==='H'?steam*waterH:e==='O'?o+steam*(1-waterH):e==='N'?nitrogen:0));
 exact(i.products,['solidResidue','tar','aqueous','rawGas'],'gasification products');const g=i.products.rawGas;exact(g,['speciesKgPerKgWetFeed','chemicalEnergyMjPerKgWetFeed'],'raw gas');exact(g.speciesKgPerKgWetFeed,GAS_SPECIES,'gas species');
 const species=Object.fromEntries(GAS_SPECIES.map(k=>[k,n(g.speciesKgPerKgWetFeed[k],100,k)])) as GasSpecies;
 const molar=(k:keyof GasSpecies)=>sum(THERMAL_ELEMENTS.map(e=>(atoms[k][e]??0)*A[e]));
 const gasElements=elements(e=>sum(GAS_SPECIES.map(k=>species[k]*(atoms[k][e]??0)*A[e]/molar(k))));
 const rawGas=product({elementsKgPerKgWetFeed:gasElements,chemicalEnergyMjPerKgWetFeed:g.chemicalEnergyMjPerKgWetFeed},'raw gas');
 if(species.CO+species.H2===0)throw new RangeError('declared raw gas must include CO or H2');
 const products={solidResidue:product(i.products.solidResidue,'solid residue'),tar:product(i.products.tar,'tar'),aqueous:product(i.products.aqueous,'aqueous'),rawGas};
 const r=ledger('GASIFICATION',i.feed,i.operation,base,inventory,products,o+nitrogen+steam),p=base.processed;
 const dryMoles=sum(GAS_SPECIES.filter(k=>k!=='H2O').map(k=>species[k]/molar(k)));
 return {...r,gasification:{oxygenKgPerDay:o*p,nitrogenKgPerDay:nitrogen*p,steamKgPerDay:steam*p,referenceCompleteOxidationOxygenKgPerDay:demand*p,oxygenEquivalenceRatio:p===0?null:o/demand,rawGasSpeciesKgPerDay:Object.fromEntries(GAS_SPECIES.map(k=>[k,species[k]*p])),dryGasKmolPerDay:dryMoles*p,dryGasMoleFractions:p===0?null:Object.fromEntries(GAS_SPECIES.filter(k=>k!=='H2O').map(k=>[k,species[k]/molar(k)/dryMoles])),coPlusH2DryMoleFraction:p===0?null:(species.CO/molar('CO')+species.H2/molar('H2'))/dryMoles,rawGasCarbonFraction:p===0?null:gasElements.C/inventory.C}};
}
export type PyrolysisResult=ReturnType<typeof calculatePyrolysis>;
export type GasificationResult=ReturnType<typeof calculateGasification>;
