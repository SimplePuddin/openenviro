/** Browser entry uses exact source bytes, not report JSON or rebased identities. */
import {inspectIntake,previewIntake} from '../../packages/core/src/terminalIntake.ts';
import {inspectOwnedAd,previewOwnedAd} from '../../packages/core/src/ownedAd.ts';
import {inspectOwnedCompost,previewOwnedCompost} from '../../packages/core/src/ownedCompost.ts';
import {inspectOwnedDisposal,previewOwnedDisposal} from '../../packages/core/src/ownedDisposal.ts';
import {inspectOwnedResidue} from '../../packages/core/src/ownedResidue.ts';
import {residueTemplate,previewResiduePlan} from '../../packages/core/src/residueLedger.ts';
import {renderResidueWorkspace} from '../../packages/core/src/residueWorkspace.ts';
import {ownMaterialBytes,decodePlan,inspectRouting,previewRouting,editorPlan,percentFraction} from '../../packages/core/src/materialRouting.ts';
import {inspectConnected,previewConnected} from '../../packages/core/src/connectedMaterial.ts';
import {projectSha256,projectJsonBytes,readProjectJson} from '../../packages/core/src/projectArchiveFormat.ts';
export const SLOTS=['archive','routing','connected','intake','disposal','ad','compost'];
function snapshot(files,count){if(!Array.isArray(files)||files.length!==count)throw Error('Required source files missing');return files.map((x,i)=>ownMaterialBytes(x,i===0?1048576:524288));}
export async function intakeTemplate(files){return (await inspectIntake(...snapshot(files,3))).planTemplate;}
export async function destinations(files){const r=await previewIntake(...snapshot(files,4));return r.destinations.filter(x=>['AD','COMPOST','THERMAL','LANDFILL'].includes(x.kind)).map(x=>({id:x.id,kind:x.kind,wetTonnesPerDay:x.daily.wetMass}));}
export async function processTemplate(files,kind,id,landfillId){const f=snapshot(files,4);if(kind==='AD')return (await inspectOwnedAd(...f,id)).planTemplate;if(kind==='COMPOST')return (await inspectOwnedCompost(...f,id)).planTemplate;if(kind==='THERMAL')return (await inspectOwnedDisposal(...f,id,landfillId)).planTemplate;throw Error('Unsupported process template');}
export async function assembleProject(files,optionalPlan=null){const f=snapshot(files,7),raw=optionalPlan===null?null:ownMaterialBytes(optionalPlan,524288);const {context}=await inspectOwnedResidue(...f);const plan=raw===null?{...residueTemplate(context),source:'No-transfer comparison baseline; not a site approval.'}:decodePlan(raw);const preview=previewResiduePlan(context,plan);const html=renderResidueWorkspace(context,plan);if(new TextEncoder().encode(html).length>262144)throw Error('Generated workspace exceeds file bound');return {context,preview,html};}

// Versioned local transport, not an extension of the V1-V9 project archive.
// Fixed magic and ordered raw slots; no paths, decompression or result data.
const BUNDLE_MAGIC=new TextEncoder().encode('OEWORK1\n');
const BUNDLE_SCHEMA='openenviro-own-project-bundle-v1';
const BUNDLE_SLOTS=[...SLOTS,'residue'];
const BUNDLE_MANIFEST_MAX=8192;
export const PROJECT_BUNDLE_MAX=1048576+7*524288+BUNDLE_MANIFEST_MAX+12;
const bundleRequire=(condition,reason)=>{if(!condition)throw Error('Project bundle: '+reason);};
function sameBytes(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
function exactKeys(obj,keys){return obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));}
export async function packProjectBundle(files,optionalPlan=null){
 const f=snapshot(files,7),optional=optionalPlan===null?null:ownMaterialBytes(optionalPlan,524288);
 // Replay before emitting a complete snapshot; retain exact input bytes.
 await assembleProject(f,optional);
 const parts=optional===null?f:[...f,optional];
 const slots=await Promise.all(parts.map(async (part,i)=>({slot:BUNDLE_SLOTS[i],bytes:part.length,sha256:await projectSha256(part)})));
 const manifest=projectJsonBytes({schema:BUNDLE_SCHEMA,slots});
 bundleRequire(manifest.length<=BUNDLE_MANIFEST_MAX,'manifest size');
 const raw=new Uint8Array(12+manifest.length+parts.reduce((n,p)=>n+p.length,0));
 raw.set(BUNDLE_MAGIC);new DataView(raw.buffer).setUint32(8,manifest.length,false);raw.set(manifest,12);
 let pos=12+manifest.length;for(const part of parts){raw.set(part,pos);pos+=part.length;}return raw;
}
export async function openProjectBundle(bytes){
 const raw=ownMaterialBytes(bytes,PROJECT_BUNDLE_MAX);
 if(sameBytes(raw.subarray(0,8),PARTIAL_MAGIC))return openPartialBundle(raw);
 bundleRequire(raw.length>=12&&sameBytes(raw.subarray(0,8),BUNDLE_MAGIC),'unsupported magic/version');
 const size=new DataView(raw.buffer).getUint32(8,false);
 bundleRequire(size>0&&size<=BUNDLE_MANIFEST_MAX&&12+size<=raw.length,'manifest length');
 const manifestBytes=raw.subarray(12,12+size),manifest=readProjectJson(manifestBytes);
 bundleRequire(exactKeys(manifest,['schema','slots'])&&manifest.schema===BUNDLE_SCHEMA&&Array.isArray(manifest.slots)&&[7,8].includes(manifest.slots.length),'manifest schema');
 bundleRequire(sameBytes(manifestBytes,projectJsonBytes(manifest)),'noncanonical manifest');
 let pos=12+size;const parts=[];
 for(const [i,entry] of manifest.slots.entries()){
  bundleRequire(exactKeys(entry,['slot','bytes','sha256'])&&entry.slot===BUNDLE_SLOTS[i]&&Number.isSafeInteger(entry.bytes)&&entry.bytes>0&&entry.bytes<=(i===0?1048576:524288)&&typeof entry.sha256==='string'&&/^[0-9a-f]{64}$/.test(entry.sha256),'slot declaration');
  bundleRequire(pos+entry.bytes<=raw.length,'truncated slot');const part=raw.slice(pos,pos+entry.bytes);pos+=entry.bytes;parts.push(part);
 }
 bundleRequire(pos===raw.length,'trailing bytes');
 const digests=await Promise.all(parts.map(projectSha256));bundleRequire(digests.every((d,i)=>d===manifest.slots[i].sha256),'source digest mismatch');
 const files=parts.slice(0,7),plan=parts[7]??null;const result=await assembleProject(files,plan);return {files,plan,result};
}

// Partial checkpoints carry verified source bytes only, not results or unvalidated drafts.
const PARTIAL_MAGIC=new TextEncoder().encode('OEWORK2\n'),PARTIAL_SCHEMA='openenviro-own-project-partial-v2';
async function validatePartial(f){
 bundleRequire(f[0]!==null&&f.some(x=>x===null),'partial selection requires archive and a missing source');
 for(let i=1;i<4;i++)bundleRequire(f[i]===null||f.slice(0,i).every(x=>x!==null),'missing upstream source');
 bundleRequire(!f.slice(4).some(x=>x!==null)||f.slice(0,4).every(x=>x!==null),'missing intake source');
 await inspectRouting(f[0]);
 if(f[1])await previewRouting(...f.slice(0,2));
 if(f[2])await previewConnected(...f.slice(0,3));
 if(f[3])await previewIntake(...f.slice(0,4));
 for(const [i,preview] of [[4,previewOwnedDisposal],[5,previewOwnedAd],[6,previewOwnedCompost]])if(f[i])await preview(...f.slice(0,4),f[i]);
}
export async function packPartialProjectBundle(files){
 bundleRequire(Array.isArray(files)&&files.length===7&&SLOTS.every((_,i)=>Object.hasOwn(files,i)),'partial slots');
 const f=files.map((v,i)=>v===null?null:ownMaterialBytes(v,i===0?1048576:524288));
 await validatePartial(f);
 const parts=f.flatMap((part,i)=>part===null?[]:[{slot:SLOTS[i],part}]);
 const slots=await Promise.all(parts.map(async({slot,part})=>({slot,bytes:part.length,sha256:await projectSha256(part)})));
 const manifest=projectJsonBytes({schema:PARTIAL_SCHEMA,slots});bundleRequire(manifest.length<=BUNDLE_MANIFEST_MAX,'manifest size');
 const raw=new Uint8Array(12+manifest.length+parts.reduce((n,p)=>n+p.part.length,0));raw.set(PARTIAL_MAGIC);new DataView(raw.buffer).setUint32(8,manifest.length,false);raw.set(manifest,12);
 let pos=12+manifest.length;for(const {part} of parts){raw.set(part,pos);pos+=part.length;}return raw;
}
async function openPartialBundle(raw){
 bundleRequire(raw.length>=12,'partial header');const size=new DataView(raw.buffer).getUint32(8,false);
 bundleRequire(size>0&&size<=BUNDLE_MANIFEST_MAX&&12+size<=raw.length,'manifest length');
 const manifestBytes=raw.subarray(12,12+size),manifest=readProjectJson(manifestBytes);
 bundleRequire(exactKeys(manifest,['schema','slots'])&&manifest.schema===PARTIAL_SCHEMA&&Array.isArray(manifest.slots)&&manifest.slots.length>=1&&manifest.slots.length<=6&&sameBytes(manifestBytes,projectJsonBytes(manifest)),'partial manifest schema');
 const files=Array(7).fill(null);let pos=12+size,prev=-1;
 for(const entry of manifest.slots){const i=SLOTS.indexOf(entry?.slot);bundleRequire(i>prev&&exactKeys(entry,['slot','bytes','sha256'])&&Number.isSafeInteger(entry.bytes)&&entry.bytes>0&&entry.bytes<=(i===0?1048576:524288)&&typeof entry.sha256==='string'&&/^[0-9a-f]{64}$/.test(entry.sha256),'partial slot declaration');prev=i;bundleRequire(pos+entry.bytes<=raw.length,'truncated slot');const part=raw.slice(pos,pos+entry.bytes);pos+=entry.bytes;bundleRequire(await projectSha256(part)===entry.sha256,'source digest mismatch');files[i]=part;}
 bundleRequire(pos===raw.length,'trailing bytes');await validatePartial(files);return {files,plan:null,result:null};
}

// Editor schema is presentation-only. The existing exact-source adapters remain
// the authority for every domain, capacity, provenance and conservation check.
const labels=(en,tr,de)=>[en,tr,de];
const sourceKinds=['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'];
const fixedDestinations=[['digester','AD',labels('Anaerobic digestion','Anaerobik çürütme','Anaerobe Vergärung')],['compost','COMPOST',labels('Compost','Kompost','Kompostierung')],['thermal','THERMAL',labels('Thermal','Termal','Thermisch')],['landfill','LANDFILL',labels('Landfill','Düzenli depolama','Deponie')],['external','OTHER',labels('Other boundary','Diğer sınır','Andere Grenze')],['unresolved','UNRESOLVED',labels('Unresolved','Çözülmemiş','Ungeklärt')]];
const F='0–1';
function field(path,label,unit='',type='number',options=[]){return {path:path.join('.'),label,unit,type,options};}
function numberFields(prefix,defs){return defs.map(([key,en,tr,de,unit,type])=>field([...prefix,key],labels(en,tr,de),unit,type??'number'));}
function sourceFields(prefix){return [field([...prefix,'kind'],labels('Source type','Kaynak türü','Quellentyp'),'','choice',sourceKinds),field([...prefix,'citation'],labels('Source / assumption reference','Kaynak / varsayım açıklaması','Quelle / Annahmebeleg'),'','text')];}
const group=(title,fields)=>({title,fields});
const groupWithSource=(title,prefix,defs)=>group(title,[...numberFields(prefix,defs),...sourceFields([...prefix,'source'])]);
const AD_FEED=[['volatileFractionOfSolids','Volatile fraction of dry solids','Kuru katının uçucu kısmı','Organischer Anteil der Trockensubstanz',F],['degradableFractionOfVs','Degradable fraction of volatile solids','Uçucu katının bozunabilir kısmı','Abbaubarer Anteil der organischen TS',F],['conversionFraction','Conversion of degradable substrate','Bozunabilir substrat dönüşümü','Umsetzung des abbaubaren Substrats',F]];
const AD_REACTOR=[['addedWaterKgPerDay','Added pure water','Eklenen saf su','Zugesetztes Reinwasser','kg/day'],['slurryDensityKgPerM3','Slurry density','Bulamaç yoğunluğu','Substratdichte','kg/m³'],['minHrtDays','Minimum hydraulic retention time','Asgari hidrolik bekleme süresi','Minimale hydraulische Verweilzeit','day'],['maxOlrKgVsPerM3Day','Maximum organic loading rate','Azami organik yükleme','Maximale Raumbelastung','kg VS/(m³·day)'],['workingVolumeFraction','Working volume fraction','Çalışma hacmi oranı','Nutzvolumenanteil',F],['inletTempC','Inlet temperature','Giriş sıcaklığı','Einlauftemperatur','°C'],['reactorTempC','Reactor temperature','Reaktör sıcaklığı','Reaktortemperatur','°C'],['slurryHeatCapacityKjPerKgK','Slurry specific heat capacity','Bulamaç özgül ısı kapasitesi','Spezifische Wärmekapazität','kJ/(kg·K)'],['heatLossKwhPerDay','Daily heat loss','Günlük ısı kaybı','Täglicher Wärmeverlust','kWh/day'],['auxElectricKwhPerDay','Auxiliary electricity','Yardımcı elektrik tüketimi','Eigenstrombedarf','kWh/day']];
const AD_GAS=[['gasCaptureFraction','Methane capture fraction','Metan toplama oranı','Methanerfassungsanteil',F],['chpFractionOfCaptured','Captured gas to CHP','Toplanan gazın kojenerasyona giden oranı','Erfasstes Gas zum BHKW',F],['flareFractionOfCaptured','Captured gas to flare','Toplanan gazın meşaleye giden oranı','Erfasstes Gas zur Fackel',F],['chpDestructionFraction','CHP methane destruction fraction','Kojenerasyonda metan yıkım oranı','Methanabbau im BHKW',F],['flareDestructionFraction','Flare methane destruction fraction','Meşalede metan yıkım oranı','Methanabbau in der Fackel',F],['methaneLhvKwhPerNm3','Methane lower heating value','Metan alt ısıl değeri','Methanheizwert','kWh/Nm³'],['chpElectricEfficiency','CHP electrical efficiency','Kojenerasyon elektrik verimi','Elektrischer BHKW-Wirkungsgrad',F],['chpHeatEfficiency','CHP heat efficiency','Kojenerasyon ısı verimi','Thermischer BHKW-Wirkungsgrad',F]];
const AD_RESIDUE=[['ammoniaRetainedFraction','Ammonia retained in digestate','Digestatta tutulan amonyak oranı','Ammoniakanteil im Gärrest',F],['sulfideRetainedFraction','Sulfide retained in digestate','Digestatta tutulan sülfür oranı','Sulfidanteil im Gärrest',F],['cakeSolidsFraction','Solids sent to cake','Keke geçen katı oranı','Feststoffanteil im Presskuchen',F],['cakeWaterFraction','Water sent to cake','Keke geçen su oranı','Wasseranteil im Presskuchen',F],['cakeSolutesFraction','Solutes sent to cake','Keke geçen çözünmüş madde oranı','Gelöste Stoffe im Presskuchen',F]];
const THERMAL_OP=[['capacityKgPerHour','Nominal wet feed capacity','Nominal yaş besleme kapasitesi','Nennkapazität Nassabfall','kg/h'],['scheduledHoursPerDay','Scheduled operation hours','Planlanan çalışma süresi','Geplante Betriebsstunden','h/day'],['availabilityFraction','Availability','Kullanılabilirlik','Verfügbarkeit',F],['minimumWasteLhvMjPerKg','Minimum as-received waste LHV','Asgari yaş atık alt ısıl değeri','Mindestheizwert im Anlieferungszustand','MJ/kg'],['excessAirRatio','Actual / theoretical air ratio','Gerçek / teorik hava oranı','Luftüberschusszahl','ratio'],['boilerEfficiency','Boiler efficiency','Kazan verimi','Kesselwirkungsgrad',F],['electricFractionOfRecovered','Recovered energy to electricity','Geri kazanılan enerjinin elektrik oranı','Stromanteil der rückgewonnenen Energie',F],['heatFractionOfRecovered','Recovered energy to heat','Geri kazanılan enerjinin ısı oranı','Wärmeanteil der rückgewonnenen Energie',F],['heatUtilizationFraction','Useful fraction of heat','Kullanılan ısı oranı','Wärmenutzungsanteil',F],['auxElectricKwhPerDay','Auxiliary electricity','Yardımcı elektrik tüketimi','Eigenstrombedarf','kWh/day'],['flyAshFraction','Inert ash to fly ash','Uçucu küle geçen inert kül oranı','Flugascheanteil der Inertstoffe',F],['flyAshCaptureFraction','Fly ash capture fraction','Uçucu kül tutma oranı','Flugascheabscheidung',F]];
const LANDFILL=[['compactedDensity','Compacted wet waste density','Sıkıştırılmış yaş atık yoğunluğu','Verdichtete Nassabfalldichte','t/m³'],['coverFractionOfWasteVolume','Cover / waste volume','Örtü / atık hacmi oranı','Abdeckung / Abfallvolumen','ratio'],['reserveFraction','Airspace reserve / occupied volume','Hacim rezervi / kullanılan hacim','Volumenreserve / belegtes Volumen','ratio'],['availableAirspace','Available airspace (optional)','Mevcut hava hacmi (isteğe bağlı)','Verfügbares Deponievolumen (optional)','m³','nullable']];
const COMP_AIR=[['oxygenMassFraction','Oxygen mass fraction of air','Havadaki oksijen kütle oranı','Sauerstoffmassenanteil der Luft',F],['airDensity','Dry air density','Kuru hava yoğunluğu','Trockenluftdichte','kg/m³'],['airFactor','Air supply / theoretical demand','Hava beslemesi / teorik ihtiyaç','Luftzufuhr / theoretischer Bedarf','ratio'],['deliveryHours','Daily air delivery hours','Günlük hava besleme süresi','Tägliche Belüftungsstunden','h/day']];
const allFields=m=>m.groups.flatMap(g=>g.fields);
function readAt(o,path){for(const p of path.split('.'))o=o?.[p];return o;}
function putAt(o,path,value){const keys=path.split('.'),last=keys.pop();for(const k of keys){if(o[k]==null)o[k]={};o=o[k];}o[last]=value;}
function decimal(raw){const s=String(raw).trim();if(s.length>128||!/^[-+]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[-+]?\d+)?$/i.test(s))throw Error('Explicit decimal required');const n=Number(s.replace(',','.'));if(!Number.isFinite(n)||(n===0&&/[1-9]/.test(s.split(/e/i)[0])))throw Error('Decimal overflow or underflow');return n===0?0:n;}
function percent(raw){const s=String(raw).trim().replace(',','.');if(s==='')return 0;if(!/^(?:\d{1,3})(?:\.\d{1,4})?$/.test(s))throw Error('Allocation percent requires at most four decimal places');const [whole,frac='']=s.split('.');const ppm=Number(whole)*10000+Number(frac.padEnd(4,'0'));if(ppm>1000000)throw Error('Allocation exceeds 100%');return ppm;}
function valueOf(f,raw){if(f.type==='percent')return percent(raw);if(f.type==='explicit-percent')return percentFraction(raw);if(f.type==='nullable'&&String(raw).trim()==='')return null;if(f.type==='text'){if(!String(raw).trim())throw Error('Explicit declaration required');return String(raw).trim();}if(f.type==='choice'){if(!f.options.includes(raw))throw Error('Explicit selection required');return raw;}return decimal(raw);}
function valuesFor(groups,plan){return Object.fromEntries(groups.flatMap(g=>g.fields).map(f=>{const v=readAt(plan,f.path);return [f.path,v===undefined||v===null?'':String(v)];}));}
function componentTitle(id){return labels('Component '+id,'Bileşen '+id,'Komponente '+id);}
// The guided entry is deliberately bounded: one shared sorting facility, one
// stage, one product, and explicit classifications for every terminal output.
// Advanced plans still use their original import contract; no automatic rebase.
export const editorSourceCount=kind=>kind==='ROUTING'?1:(kind==='NETWORK'||kind==='NETWORK2')?2:kind==='INTAKE'?3:4;
const routingChoices=[
 ['sorting-inlet','FACILITY_INLET',labels('Sorting facility','Ayırma tesisi','Sortieranlage')],
 ['disposal','DISPOSAL',labels('Direct disposal','Doğrudan bertaraf','Direkte Entsorgung')],
 ['external','OTHER_BOUNDARY',labels('Other boundary','Diğer sınır','Andere Grenze')],
 ['unresolved','UNRESOLVED',labels('Unresolved','Çözülmemiş','Ungeklärt')]
];
const terminalKinds=['DISPOSAL','OTHER_BOUNDARY','UNRESOLVED'];
const networkOutputs=[['product','product',labels('Product stream','Ürün akımı','Produktstrom')],['other','other',labels('Other outflow','Diğer çıkış','Anderer Abfluss')],['capacity-bypass','capacity-bypass',labels('Capacity bypass','Kapasite aşımı','Kapazitätsumgehung')],['final-reject','final-reject',labels('Final reject','Nihai ret','Endrest')]];
const networkRows=kind=>kind==='NETWORK2'?[networkOutputs[0],['product2','product2',labels('Second product stream','İkinci ürün akımı','Zweiter Produktstrom')],...networkOutputs.slice(1)]:networkOutputs;
const blankFields=groups=>Object.fromEntries(groups.flatMap(g=>g.fields).map(f=>[f.path,'']));
async function upstreamModel(f,kind){
 if(kind==='ROUTING'){
  const inspection=await inspectRouting(f[0]);
  const groups=inspection.source.components.map((c,i)=>group(labels(c.componentName,c.componentName,c.componentName),routingChoices.map((d,j)=>field(['route',i,j],d[2],'%','explicit-percent'))));
  return {kind,plan:inspection.planTemplate,inspection,groups,values:blankFields(groups)};
 }
 const inspection=await inspectConnected(...f);
 if(!inspection.inlets.some(d=>d.vector.wetMass>0))throw Error('A positive sorting inlet is required for the guided network');
 const groups=[group(labels('Single sorting facility','Tek ayırma tesisi','Eine Sortieranlage'),[...numberFields(['stage'],[['capacityTonnesPerHour','Wet feed capacity','Yaş besleme kapasitesi','Nassgutkapazität','t/h'],['operatingHours','Operating hours','Çalışma saati','Betriebsstunden','h/day']]),field(['stage','availability'],labels('Availability','Kullanılabilirlik','Verfügbarkeit'),'%','explicit-percent'),...sourceFields(['facility'])])];
 for(const [i,c] of inspection.components.entries())groups.push(group(labels(c.componentName,c.componentName,c.componentName),[field(['component',i,'target'],labels('Target product component?','Hedef ürün bileşeni mi?','Zielproduktkomponente?'),'','choice',['YES','NO']),field(['component',i,'product'],labels('Share to product','Ürüne giden pay','Produktanteil'),'%','explicit-percent'),...(kind==='NETWORK2'?[field(['component',i,'target2'],labels('Target for second product?','İkinci ürünün hedef bileşeni mi?','Zielkomponente für zweites Produkt?'),'','choice',['YES','NO']),field(['component',i,'product2'],labels('Share to second product','İkinci ürüne giden pay','Anteil zum zweiten Produkt'),'%','explicit-percent')]:[]),field(['component',i,'other'],labels('Share to other outflow','Diğer çıkışa giden pay','Anderer Abflussanteil'),'%','explicit-percent')]));
 groups.push(group(labels('Classify every output (remaining share is final reject)','Her çıkışı sınıflandır (kalan pay nihai rettir)','Jeden Ausgang klassifizieren (Restanteil ist Endrest)'),networkRows(kind).map(([key,_,title])=>field(['output',key],title,'','choice',terminalKinds))));
 return {kind,plan:inspection.planTemplate,projectBasis:inspection.projectBasis,inspection,groups,values:blankFields(groups)};
}
function upstreamPlan(model,values){
 const i=model.inspection;
 if(model.kind==='ROUTING'){
  const p=editorPlan(i,routingChoices.map(([id,disposition])=>({id,disposition})),i.source.components.map((_,n)=>routingChoices.map((_,j)=>values['route.'+n+'.'+j]??'')));
  const used=new Set();for(const a of p.allocations){a.shares=a.shares.filter(x=>x.fraction>0);for(const x of a.shares)used.add(x.destinationId);}
  p.destinations=p.destinations.filter(d=>used.has(d.id));return p;
 }
 const fields=Object.fromEntries(allFields(model).map(f=>[f.path,f]));
 const v=key=>valueOf(fields[key],values[key]??'');
 const alloc=key=>i.components.map((c,n)=>({componentId:c.id,fraction:v('component.'+n+'.'+key)}));
 const product=(id,target)=>{const targetComponentIds=i.components.filter((_,n)=>v('component.'+n+'.'+target)==='YES').map(c=>c.id);if(!targetComponentIds.length)throw Error('Select at least one product target component');return {id,targetComponentIds,allocations:alloc(id)};};
 const products=[product('product','target')];if(model.kind==='NETWORK2')products.push(product('product2','target2'));
 const stage={id:'sorting',capacityTonnesPerHour:v('stage.capacityTonnesPerHour'),operatingHours:v('stage.operatingHours'),availabilityFraction:v('stage.availability'),products,otherOutflow:{id:'other',allocations:alloc('other')}};
 return {...i.planTemplate,entryRoutes:i.inlets.map(d=>({destinationId:d.id,facilityId:'sorting'})),facilities:[{id:'sorting',provenance:{kind:v('facility.kind'),citation:v('facility.citation')},stages:[stage],outputs:networkRows(model.kind).map(([key,id])=>({streamKey:JSON.stringify([key==='product2'?'product':key,'sorting',id]),target:{kind:v('output.'+key),id:'sorting-'+id}}))}]};
}
export async function editorModel(files,kind,id,landfillId,existing=null){
 const f=snapshot(files,editorSourceCount(kind)),raw=existing===null?null:ownMaterialBytes(existing,524288);let inspected,plan,groups=[];
 if(kind==='ROUTING'||kind==='NETWORK'||kind==='NETWORK2'){if(raw!==null)throw Error('Import advanced plans through the file selector; guided editor starts a new declaration');return upstreamModel(f,kind);}
 if(kind==='INTAKE'){
  inspected=await inspectIntake(...f);plan=inspected.planTemplate;
  groups.push(group(labels('Time basis','Zaman temeli','Zeitbasis'),[field(['annualization'],labels('Time basis','Zaman temeli','Zeitbasis'),'','choice',['DESIGN_DAY_ONLY','REPEAT_DESIGN_DAY']),field(['repeatAssumption'],labels('Repeat assumption (required only for represented year)','Tekrar varsayımı (yalnızca temsil edilen yıl için zorunlu)','Wiederholungsannahme (nur für das Bezugsjahr erforderlich)'),'','optional-text')]));
  for(const [i,d] of fixedDestinations.entries())groups.push(group(d[2],[...([4,5].includes(i)?[]:[field(['destination',i,'capacity'],labels('Declared daily capacity (optional)','Beyan edilen günlük kapasite (isteğe bağlı)','Angegebene Tageskapazität (optional)'),'t/day','nullable')]),...sourceFields(['destination',i,'provenance'])]));
  for(const [i,row] of inspected.terminals.entries()){const mass=String(Number(row.vector.wetMass.toPrecision(8))),route=(row.origin.facilityId??row.origin.destinationId)+' → '+row.previousTarget.id;groups.push(group(labels('Terminal '+row.linkIndex+' · '+route+' · '+mass+' t/day','Terminal '+row.linkIndex+' · '+route+' · '+mass+' t/gün','Endstrom '+row.linkIndex+' · '+route+' · '+mass+' t/Tag'),fixedDestinations.map((d,j)=>field(['share',i,j],d[2],'%','percent'))));}
  return {kind,plan,groups,values:Object.fromEntries(groups.flatMap(g=>g.fields).map(f=>[f.path,'']))};
 }
 if(kind==='AD'){
  inspected=await inspectOwnedAd(...f,id);plan=inspected.planTemplate;
  for(const [i,d] of plan.declarations.entries()){const prefix=['declarations',i];groups.push(group(componentTitle(d.id),[...numberFields(prefix,AD_FEED),...['C','H','O','N','S'].map(e=>field([...prefix,'substrate',e],labels('Substrate '+e,'Substrat '+e,'Substrat '+e),F)),...sourceFields([...prefix,'source'])]));}
  groups.push(group(labels('Reactor','Reaktör','Reaktor'),[field(['settings','regime'],labels('Temperature regime','Sıcaklık rejimi','Temperaturregime'),'','choice',['MESOPHILIC','THERMOPHILIC']),...numberFields(['settings'],AD_REACTOR)]),group(labels('Gas and energy','Gaz ve enerji','Gas und Energie'),numberFields(['settings'],AD_GAS)),groupWithSource(labels('Digestate and operating source','Digestat ve işletme kaynağı','Gärrest und Betriebsquelle'),['settings'],AD_RESIDUE));
 }else if(kind==='COMPOST'){
  inspected=await inspectOwnedCompost(...f,id);plan=inspected.planTemplate;
  for(const [i,d] of plan.oxidation.entries())groups.push(groupWithSource(componentTitle(d.id),['oxidation',i],[['fraction','Dry oxidation proxy fraction','Kuru oksidasyon vekil oranı','Oxidationsanteil der Trockensubstanz',F]]));
  groups.push(groupWithSource(labels('Added water','İlave su','Zusatzwasser'),['water'],[['addedTonnesPerDay','Added pure water','Eklenen saf su','Zugesetztes Reinwasser','t/day']]),groupWithSource(labels('Dry air','Kuru hava','Trockenluft'),['air'],COMP_AIR));
 }else if(kind==='THERMAL'){
  inspected=await inspectOwnedDisposal(...f,id,landfillId);plan=inspected.planTemplate;
  groups.push(group(labels('Fuel declaration','Yakıt beyanı','Brennstoffangabe'),[field(['thermal','ashPolicy'],labels('Screening: P and unknown dry mass inert, no chlorine','Tarama: P ve bilinmeyen kuru madde inert, klor yok','Screening: P und unbekannte Trockenmasse inert, kein Chlor'),'','choice',['CHONS_ONLY_P_AND_UNCHARACTERIZED_INERT_NO_CHLORINE_ASSUMED']),field(['thermal','heatingValue','basis'],labels('Heating value basis','Isıl değer temeli','Heizwertbasis'),'','choice',['DRY_HHV','DRY_LHV','AS_RECEIVED_LHV']),field(['thermal','heatingValue','mjPerKg'],labels('Declared heating value','Beyan edilen ısıl değer','Angegebener Heizwert'),'MJ/kg'),field(['thermal','fossilCarbonFraction'],labels('Fossil carbon fraction','Fosil karbon oranı','Fossiler Kohlenstoffanteil'),F),...sourceFields(['thermal','source'])]),groupWithSource(labels('Thermal operation','Termal işletme','Thermischer Betrieb'),['thermal','operation'],THERMAL_OP),groupWithSource(labels('Direct landfill','Doğrudan depolama','Direkte Deponierung'),['landfill'],LANDFILL));
 }else throw Error('Unknown editor kind');
 if(raw!==null){const candidate=decodePlan(raw);if(kind==='THERMAL'?(candidate.thermalDestinationId!==id||candidate.landfillDestinationId!==landfillId):candidate.destinationId!==id)throw Error('Selected plan destination differs');await verifyEdited(f,kind,raw);plan=candidate;}
 return {kind,plan,groups,values:valuesFor(groups,plan)};
}
async function verifyEdited(f,kind,bytes){if(kind==='ROUTING')return previewRouting(...f,bytes);if(kind==='NETWORK'||kind==='NETWORK2')return previewConnected(...f,bytes);if(kind==='INTAKE')return previewIntake(...f,bytes);if(kind==='AD')return previewOwnedAd(...f,bytes);if(kind==='COMPOST')return previewOwnedCompost(...f,bytes);if(kind==='THERMAL')return previewOwnedDisposal(...f,bytes);throw Error('Unknown editor kind');}
export async function completeEditor(files,model,values){
 const f=snapshot(files,editorSourceCount(model.kind));const upstream=model.kind==='ROUTING'||model.kind==='NETWORK'||model.kind==='NETWORK2';const p=upstream?upstreamPlan(model,values):JSON.parse(JSON.stringify(model.plan));
 if(upstream){/* Plan already assembled from explicit upstream declarations. */}
 else if(model.kind==='INTAKE'){
  p.annualization=valueOf(allFields(model)[0],values.annualization);p.repeatAssumption=p.annualization==='REPEAT_DESIGN_DAY'?String(values.repeatAssumption??'').trim():null;
  if(p.annualization==='DESIGN_DAY_ONLY'&&String(values.repeatAssumption??'').trim())throw Error('Daily-only plan cannot declare a repeat assumption');
  const used=new Set();p.allocations=p.allocations.map((a,i)=>({...a,shares:fixedDestinations.flatMap((d,j)=>{const partsPerMillion=percent(values['share.'+i+'.'+j]??'');if(!partsPerMillion)return [];used.add(j);return [{destinationId:d[0],partsPerMillion}];})}));
  p.destinations=fixedDestinations.flatMap((d,i)=>{if(!used.has(i))return [];const base='destination.'+i+'.';return [{id:d[0],kind:d[1],capacityWetTonnesPerDay:i>=4?null:String(values[base+'capacity']??'').trim()===''?null:decimal(values[base+'capacity']),provenance:{kind:values[base+'provenance.kind'],citation:String(values[base+'provenance.citation']??'').trim()}}];});
 }else for(const field of allFields(model)){try{putAt(p,field.path,valueOf(field,values[field.path]??''));}catch(error){throw Error(field.path+': '+error.message);}}
 const json=JSON.stringify(p,null,2)+'\n',bytes=Uint8Array.from(new TextEncoder().encode(json));if(bytes.length>524288)throw Error('Plan exceeds size limit');const report=await verifyEdited(f,model.kind,bytes);if(report.status!=='PREVIEW'||report.application!=='NOT_APPLIED')throw Error('Plan preview did not complete');return {json,plan:p};
}
