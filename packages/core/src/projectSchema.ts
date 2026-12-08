/** Strict, side-effect-free shared-city document boundary. Internal, not public SDK. */
import {parseCityScenario,type CityScenario} from './cityScenario.ts'
import {PROJECT_PARAMETER_KEYS,PROJECT_PARAMETERS,type ProjectParameter} from './projectContracts.ts'
import type {ProjectDraft} from './projectTemplates.ts'
export const PROJECT_MODEL_FINGERPRINT='sha256:09ab9839ad11d16f81cefae467927c399461885d502ea4b9492d459dc5e9b5ac'
export const PROJECT_SCOPE='Shared city population, annual waste and allocation only. Fleet routes, compost chemistry, facility design, landfill geometry and gas operation remain in their labs.'
export type ProjectOrigin='missing'|'user'|'synthetic'|'legacy'|'published'
export type ProjectSource={id:string;kind:Exclude<ProjectOrigin,'missing'>;title:string;publisher:string;url:string;licence:string;period:string;geography:string;note:string}
export type ProjectValue={value:number|null;source:ProjectOrigin;sourceId:string|null}
export type ProjectDocument={kind:'openenviro-project';schemaVersion:1;id:string;title:string;location:{city:string;country:string};revision:number;model:{id:'city-planning-v1';fingerprint:string};parameters:Record<ProjectParameter,ProjectValue>;sources:ProjectSource[]}
const sourceKinds=['user','synthetic','legacy','published'] as const
const invalid=(message:string):never=>{throw new RangeError(message)}
function object(value:unknown,keys:readonly string[],label:string):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return invalid(label+': plain object required')
 const r=value as Record<string,unknown>
 if(Reflect.ownKeys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)||Object.getOwnPropertyDescriptor(r,k)?.get!==undefined||Object.getOwnPropertyDescriptor(r,k)?.set!==undefined))return invalid(label+': missing, unsupported or accessor field')
 return r
}
function text(value:unknown,max:number,label:string){if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(value))return invalid(label+': invalid text');return value}
function id(value:unknown){const s=text(value,80,'ID');if(!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(s))return invalid('Invalid ID');return s}
/** Portable lexical metadata contract, identical to the Python archive reader.
 * No URL normalization, implicit IDN conversion, DNS assertion or network access. */
function sourceUrl(url:string){
 if(!url)return
 if(/[\u0000-\u0020\u007f-\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff\\]/u.test(url))return invalid('Source URL contains whitespace, controls or a backslash')
 const match=/^https?:\/\/([^/?#]+)(?:[/?#].*)?$/i.exec(url)
 if(!match)return invalid('Source URL must use explicit HTTP(S)')
 const authority=match[1].split(':')
 if(authority.length>2||authority[0].includes('@'))return invalid('Source URL credentials and IPv6 are unsupported')
 const [host,port]=authority
 if(!host||host.length>253||(port!==undefined&&(!/^[0-9]{1,5}$/.test(port)||Number(port)>65535)))return invalid('Invalid source URL host or port')
 const labels=host.split('.')
 if(labels.some(label=>label.length>63||!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)))return invalid('Source URL requires ASCII hostname labels')
 if(labels.length===4&&labels.every(label=>/^[0-9]+$/.test(label))){
  if(labels.some(label=>!/^(?:0|[1-9][0-9]{0,2})$/.test(label)||Number(label)>255))return invalid('Source URL requires canonical dotted IPv4')
 }else if(/^(?:[0-9]+|0x[0-9a-f]*)$/i.test(labels.at(-1)!))return invalid('Source URL numeric host must be canonical dotted IPv4')
}
function source(value:unknown):ProjectSource{
 const r=object(value,['id','kind','title','publisher','url','licence','period','geography','note'],'Source')
 if(!sourceKinds.includes(r.kind as ProjectSource['kind']))return invalid('Unsupported source kind')
 const s:ProjectSource={id:id(r.id),kind:r.kind as ProjectSource['kind'],title:text(r.title,240,'Source title'),publisher:text(r.publisher,240,'Publisher'),url:text(r.url,2048,'Source URL'),licence:text(r.licence,240,'Licence'),period:text(r.period,120,'Period'),geography:text(r.geography,240,'Geography'),note:text(r.note,2000,'Source note')}
 if(!s.title.trim())return invalid('Source title required')
 sourceUrl(s.url)
 if(s.kind==='published'&&[s.publisher,s.url,s.licence,s.period,s.geography].some(x=>!x.trim()))return invalid('Published sources require publisher, URL, licence, period and geography declarations')
 return s
}
export function parseProjectDocument(value:unknown):ProjectDocument{
 const r=object(value,['kind','schemaVersion','id','title','location','revision','model','parameters','sources'],'Project')
 if(r.kind!=='openenviro-project'||r.schemaVersion!==1)return invalid('Unsupported project format')
 if(typeof r.revision!=='number'||!Number.isSafeInteger(r.revision)||r.revision<1||r.revision>1e9)return invalid('Invalid project revision')
 const location=object(r.location,['city','country'],'Location'),model=object(r.model,['id','fingerprint'],'Model')
 if(model.id!=='city-planning-v1'||model.fingerprint!==PROJECT_MODEL_FINGERPRINT)return invalid('Unsupported project model identity')
 if(!Array.isArray(r.sources)||r.sources.length>32)return invalid('At most 32 source declarations are supported')
 const a=r.sources
 if(Reflect.ownKeys(a).length!==a.length+1)return invalid('Invalid source array')
 const sources=Array.from({length:a.length},(_,i)=>{const p=Object.getOwnPropertyDescriptor(a,i);if(!p||!('value' in p))return invalid('Invalid source entry');return source(p.value)})
 if(new Set(sources.map(s=>s.id)).size!==sources.length)return invalid('Duplicate source ID')
 const values=object(r.parameters,PROJECT_PARAMETER_KEYS,'Parameters'),parameters={} as ProjectDocument['parameters']
 for(const key of PROJECT_PARAMETER_KEYS){
  const p=object(values[key],['value','source','sourceId'],'Parameter '+key),spec=PROJECT_PARAMETERS[key]
  if(p.value===null){if(p.source!=='missing'||p.sourceId!==null)return invalid('Missing value must retain missing provenance');parameters[key]={value:null,source:'missing',sourceId:null};continue}
  if(!sourceKinds.includes(p.source as ProjectSource['kind'])||typeof p.value!=='number'||!Number.isFinite(p.value)||p.value<spec.minimum||(key!=='basePopulation'&&p.value>spec.maximum)||(spec.integer&&key!=='basePopulation'&&!Number.isSafeInteger(p.value)))return invalid('Invalid parameter '+key)
  // Match the existing city model's finite nonnegative population domain.
  // Source declarations never change numerical validity; the guided starter
  // separately retains its whole-person boundary for new teaching projects.
  if(typeof p.sourceId!=='string'||!sources.some(s=>s.id===p.sourceId&&s.kind===p.source))return invalid('Missing or mismatched source reference for '+key)
  parameters[key]={value:Object.is(p.value,-0)?0:p.value,source:p.source as ProjectOrigin,sourceId:p.sourceId}
 }
 return {kind:'openenviro-project',schemaVersion:1,id:id(r.id),title:text(r.title,120,'Project title'),location:{city:text(location.city,120,'City'),country:text(location.country,120,'Country')},revision:r.revision,model:{id:'city-planning-v1',fingerprint:PROJECT_MODEL_FINGERPRINT},parameters,sources}
}
export function projectSource(kind:Exclude<ProjectOrigin,'missing'>,extra:Partial<ProjectSource>={}):ProjectSource{
 return source({id:'source-'+kind,kind,title:kind==='synthetic'?'OpenEnviro synthetic teaching assumptions':kind==='legacy'?'Imported legacy city inputs':'User-supplied planning inputs',publisher:'',url:'',licence:'Unspecified; local private use',period:'',geography:'',note:kind==='synthetic'?'Teaching assumptions; not measurements or standards.':kind==='legacy'?'Legacy inputs; original provenance unverified.':'Source declaration; independently unverified.',...extra})
}
function baseDocument(projectId:string,title:string,city:string,country:string):ProjectDocument{
 return {kind:'openenviro-project',schemaVersion:1,id:projectId,title,location:{city,country},revision:1,model:{id:'city-planning-v1',fingerprint:PROJECT_MODEL_FINGERPRINT},parameters:Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,{value:null,source:'missing',sourceId:null}])) as ProjectDocument['parameters'],sources:[]}
}
export function projectDocumentFromScenario(value:CityScenario,projectId=value.id):ProjectDocument{
 const scenario=parseCityScenario(value),document=baseDocument(projectId,scenario.name,scenario.city.name,scenario.city.country)
 const legacy=projectSource('legacy',{note:scenario.provenance.note,period:`${scenario.projection.startYear}–${scenario.projection.endYear}`,geography:`${scenario.city.name}, ${scenario.city.country}`})
 document.sources=[legacy]
 for(const key of PROJECT_PARAMETER_KEYS)document.parameters[key]={value:key==='designYear'?scenario.designYear:scenario.projection[key],source:'legacy',sourceId:legacy.id}
 return parseProjectDocument(document)
}
export function projectDocumentFromDraft(draft:ProjectDraft):ProjectDocument{
 const document=baseDocument(draft.id,draft.name.trim(),draft.city.trim(),draft.country.trim())
 for(const key of PROJECT_PARAMETER_KEYS){const v=draft.parameters[key];if(v.value===null)continue;const s=projectSource(v.source);if(!document.sources.some(x=>x.id===s.id))document.sources.push(s);document.parameters[key]={value:v.value,source:v.source,sourceId:s.id}}
 return parseProjectDocument(document)
}
export function editProjectDocument(value:ProjectDocument,edits:Partial<Record<ProjectParameter,number|null>>,identity:Partial<{title:string;city:string;country:string}>={}):ProjectDocument{
 const d=parseProjectDocument(value);if(d.revision>=1e9)return invalid('Revision limit reached')
 const unknown=Object.keys(edits).filter(k=>!PROJECT_PARAMETER_KEYS.includes(k as ProjectParameter));if(unknown.length)return invalid('Unknown edited parameter')
 const candidate=projectSource('user');let user=d.sources.find(s=>JSON.stringify(s)===JSON.stringify(candidate))
 for(const key of PROJECT_PARAMETER_KEYS)if(Object.hasOwn(edits,key)){
  const v=edits[key]!;if(v===null){d.parameters[key]={value:null,source:'missing',sourceId:null};continue}
  if(!user){let i=0;while(d.sources.some(s=>s.id===candidate.id))candidate.id='source-user-'+(++i);user=candidate;d.sources.push(user)}
  d.parameters[key]={value:v,source:'user',sourceId:user.id}
 }
 if(identity.title!==undefined)d.title=identity.title;if(identity.city!==undefined)d.location.city=identity.city;if(identity.country!==undefined)d.location.country=identity.country
 const used=new Set(Object.values(d.parameters).map(p=>p.sourceId));d.sources=d.sources.filter(s=>used.has(s.id));d.revision++
 return parseProjectDocument(d)
}
export function forkProjectDocument(value:ProjectDocument,newId:string):ProjectDocument{const d=parseProjectDocument(value);d.id=id(newId);d.revision=1;return d}
