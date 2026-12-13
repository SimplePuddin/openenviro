import Ajv2020 from 'ajv/dist/2020.js';
import {modelTools,COMMON_INPUT} from './models.mjs';
import {projectTools} from './projects.mjs';
import {checkedJson,digest,freeze,LIMITS} from './safety.mjs';
import {PACKAGE_VERSION,MODEL_FINGERPRINTS} from './identity.mjs';
import {DATA_SCHEMAS} from './resultShapes.mjs';

export const RESULT_VERSION='openenviro-tool-result-v1';
const messages={en:{missing:'Required input is missing.',invalid:'Input is invalid for this tool.',unsupported:'This operation is not supported.',failed:'The calculation could not be completed.',aborted:'The calculation was cancelled.',unverified:'Source declarations are supplied by the caller and are not independently verified.'},tr:{missing:'Gerekli girdi eksik.',invalid:'Girdi bu araç için geçerli değil.',unsupported:'Bu işlem desteklenmiyor.',failed:'Hesaplama tamamlanamadı.',aborted:'Hesaplama iptal edildi.',unverified:'Kaynak beyanları kullanıcıdan alınmıştır; bağımsız olarak doğrulanmamıştır.'},de:{missing:'Eine erforderliche Eingabe fehlt.',invalid:'Die Eingabe ist für dieses Werkzeug ungültig.',unsupported:'Dieser Vorgang wird nicht unterstützt.',failed:'Die Berechnung konnte nicht abgeschlossen werden.',aborted:'Die Berechnung wurde abgebrochen.',unverified:'Quellenangaben stammen vom Aufrufer und wurden nicht unabhängig geprüft.'}};
const issueSchema={type:'object',properties:{path:{type:'string'},code:{type:'string'},message:{type:'string'}},required:['path','code','message'],additionalProperties:false};
export const RESULT_SCHEMA=freeze({$schema:'https://json-schema.org/draft/2020-12/schema',type:'object',properties:{schemaVersion:{const:RESULT_VERSION},tool:{type:'string'},status:{enum:['READY','MISSING_INPUT','INVALID','UNSUPPORTED','ERROR']},locale:{enum:['en','tr','de']},data:{type:['object','null']},issues:{type:'array',items:issueSchema},warnings:{type:'array',items:{type:'string'}},provenance:{type:'object',properties:{inputSha256:{type:['string','null']},verification:{const:'USER_SUPPLIED_UNVERIFIED'},declarations:{type:'array'},project:{type:['object','array','null']}},required:['inputSha256','verification','declarations','project'],additionalProperties:false},model:{type:'object',properties:{package:{const:'@simplepuddin/openenviro-connect'},packageVersion:{const:PACKAGE_VERSION},id:{type:'string'},version:{type:['integer','string']},fingerprint:{type:['string','null']}},required:['package','packageVersion','id','version','fingerprint'],additionalProperties:false}},required:['schemaVersion','tool','status','locale','data','issues','warnings','provenance','model'],additionalProperties:false});
const definitions={...modelTools,...projectTools};
// Compile only schemas required by this process. Every actual input and output
// still uses the same strict Ajv options and complete published schemas.
let ajv;
const validators=new Map(),outputValidators=new Map();
const validator=(cache,key,schema)=>{
  if(!cache.has(key)){ajv??=new Ajv2020({allErrors:true,strict:true,allowUnionTypes:true,validateFormats:false});cache.set(key,ajv.compile(schema));}
  return cache.get(key);
};
export const TOOL_CATALOG=freeze(Object.entries(definitions).sort(([a],[b])=>a.localeCompare(b,'en')).map(([name,definition])=>{
  const schema={...definition.inputSchema,$schema:'https://json-schema.org/draft/2020-12/schema',properties:{...definition.inputSchema.properties,...COMMON_INPUT}};
  const outputSchema={...RESULT_SCHEMA,properties:{...RESULT_SCHEMA.properties,tool:{const:name},data:{anyOf:[DATA_SCHEMAS[name],{type:'null'}]}},allOf:[{if:{properties:{status:{const:'READY'}},required:['status']},then:{properties:{data:{type:'object'}}}}]};
  return {name,description:definition.description,inputSchema:schema,outputSchema,annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}};
}));
const schemas=new Map(TOOL_CATALOG.map(tool=>[tool.name,tool]));
export function listTools(){return checkedJson(TOOL_CATALOG);}
export function catalog(){return {schemaVersion:'openenviro-tool-catalog-v1',package:'@simplepuddin/openenviro-connect',version:PACKAGE_VERSION,tools:listTools(),limits:LIMITS,scientificStatus:'BLOCKED_EXTERNAL_ACCEPTANCE',networkRequired:false};}
function envelope(name,locale,definition,input) {return {schemaVersion:RESULT_VERSION,tool:typeof name==='string'?name:'',status:'ERROR',locale,data:null,issues:[],warnings:[messages[locale].unverified],provenance:{inputSha256:input?digest(input):null,verification:'USER_SUPPLIED_UNVERIFIED',declarations:Array.isArray(input?.sourceDeclarations)?input.sourceDeclarations:[],project:null},model:{package:'@simplepuddin/openenviro-connect',packageVersion:PACKAGE_VERSION,id:definition?.modelId??'connected-project-replay-v1',version:definition?.modelVersion??1,fingerprint:MODEL_FINGERPRINTS[name]??null}};}
function complete(result){const value=checkedJson(result,{maxBytes:LIMITS.outputBytes});if(!validator(outputValidators,schemas.has(result.tool)?result.tool:null,schemas.get(result.tool)?.outputSchema??RESULT_SCHEMA)(value))throw new Error('Internal tool result violates the published result schema.');return value;}
export function failureResult(name,code,locale='en') {if(!Object.hasOwn(messages,locale))locale='en';const result=envelope(name,locale,Object.hasOwn(definitions,name)?definitions[name]:null,null);result.issues=[{path:'',code,message:messages[locale][code==='CANCELLED'?'aborted':'failed']}];return complete(result);}
/** Sole calculation boundary for CLI, Skill and MCP. No file, shell, URL or network operations. */
export async function executeTool(name,args,options={}) {
  let locale='en',input,result;const definition=Object.hasOwn(definitions,name)?definitions[name]:null;
  try {
    input=checkedJson(args);if(input&&typeof input==='object'&&['en','tr','de'].includes(input.locale))locale=input.locale;
    result=envelope(name,locale,definition,input);
    if(options.signal?.aborted){result.issues=[{path:'',code:'CANCELLED',message:messages[locale].aborted}];return complete(result);}
    if(!definition){result.status='UNSUPPORTED';result.issues=[{path:'/tool',code:'UNSUPPORTED_TOOL',message:messages[locale].unsupported}];return complete(result);}
    const validate=validator(validators,name,schemas.get(name).inputSchema);
    if(!validate(input)) {
      const errs=validate.errors??[];const onlyMissing=errs.length>0&&errs.every(e=>e.keyword==='required'||e.keyword==='oneOf');
      result.status=onlyMissing?'MISSING_INPUT':'INVALID';result.issues=errs.slice(0,64).map(e=>({path:e.instancePath+(e.keyword==='required'?'/'+e.params.missingProperty:''),code:e.keyword==='required'?'MISSING':'SCHEMA',message:messages[locale][e.keyword==='required'?'missing':'invalid']}));return complete(result);
    }
    const {sourceDeclarations,...toolInput}=input;
    result.data=await definition.run(toolInput,{signal:options.signal});
    result.status=['READY','MISSING_INPUT','INVALID','UNSUPPORTED','ERROR'].includes(result.data?.status)?result.data.status:'READY';
    if(result.status!=='READY')result.issues=(result.data?.issues??[]).slice(0,64).map(i=>({path:i.path??i.field??'',code:i.code??'INVALID',message:i.message??messages[locale].invalid}));
    if(result.data?.metadata?.declaredProvenance)result.provenance.project=result.data.metadata.declaredProvenance;
    if(Array.isArray(result.data?.scenarios))result.provenance.project=result.data.scenarios.map(s=>s.metadata?.declaredProvenance??null);
    if(result.data?.metadata?.model){result.model.id=result.data.metadata.model.id;result.model.fingerprint=result.data.metadata.model.fingerprint;}
    if(name==='compare_scenarios'&&result.data?.compatible===true&&result.data.scenarios[0]?.metadata?.model){const model=result.data.scenarios[0].metadata.model;result.model.id=model.id;result.model.fingerprint=model.fingerprint;}
    if(result.data?.warnings)result.warnings.push(...result.data.warnings.filter(w=>typeof w==='string'));
    if(options.signal?.aborted){result.status='ERROR';result.data=null;result.issues=[{path:'',code:'CANCELLED',message:messages[locale].aborted}];}
    return complete(result);
  } catch(error) {
    result??=envelope(name,locale,definition,null);result.data=null;
    const code=typeof error?.code==='string'?error.code:error instanceof RangeError?'MODEL_DOMAIN':'CALCULATION_FAILED';
    result.status=code.startsWith('UNSUPPORTED')?'UNSUPPORTED':error instanceof RangeError||error instanceof TypeError?'INVALID':'ERROR';
    result.issues=[{path:typeof error?.path==='string'?error.path:'',code,message:messages[locale][result.status==='UNSUPPORTED'?'unsupported':result.status==='INVALID'?'invalid':'failed']}];
    return complete(result);
  }
}
