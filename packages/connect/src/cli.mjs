#!/usr/bin/env node
import {open,lstat,realpath} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
// Normal execution loads the model graph only in the bounded worker. Discovery
// and failure envelopes still come from the exact same facade as the worker.
const facade = () => import('./facade.mjs');
async function failureResult(...args) {
  return (await facade()).failureResult(...args);
}
import {runToolBounded} from './execution.mjs';
import {LIMITS,parseJson,checkedJson,fail} from './safety.mjs';
import {PACKAGE_VERSION} from './identity.mjs';

const aliases={validate:'validate_scenario',inspect:'inspect_project',replay:'replay_project',compare:'compare_scenarios',explain:'explain_parameter',report:'generate_report',export:'export_project'};
const usage=`OpenEnviro Connect ${PACKAGE_VERSION}\n\nopenenviro-connect catalog\nopenenviro-connect schema TOOL\nopenenviro-connect run TOOL [--input JSON_FILE|-]\nopenenviro-connect validate|inspect|replay|report|export --project PROJECT_JSON\nopenenviro-connect validate|inspect|replay|report|export --archive FILE.openenviro\nopenenviro-connect compare --input COMPARISON_JSON\nopenenviro-connect explain --input PARAMETER_JSON\nopenenviro-connect run inspect_material_routing --archive FILE.openenviro\nopenenviro-connect run preview_material_routing --archive FILE.openenviro --plan PLAN.json\nopenenviro-connect run replay_material_decision --archive FILE.openenviro --decision DECISION.json\nopenenviro-connect run compare_material_routing --input COMPARISON_JSON\nopenenviro-connect batch [--input JOBS_JSON|-]\n\nOptions: --locale en|tr|de, --timeout-ms 1..30000, --output NEW_FILE\nReport only: --format json|html. Export --output writes .openenviro bytes.\nExport --allow-draft permits a valid MISSING_INPUT archive; status and exit2 remain.\nJSON stdin/stdout; diagnostics on stderr. Existing output files are never replaced.\nExit codes: 0 ready, 2 invalid/missing, 3 unsupported, 4 execution, 5 file/usage.\nNo network access is required by the installed package.\n`;
function options(argv) {
  const command=argv.shift()??'help';const out={command,tool:command==='run'||command==='schema'?argv.shift():aliases[command]};
  const allowed=new Set(['--input','--project','--archive','--output','--locale','--timeout-ms','--format','--plan','--decision']);
  while(argv.length){const key=argv.shift();if(key==='--allow-draft'){if(command!=='export'||Object.hasOwn(out,key))fail('USAGE','Draft output is only supported by export.');out[key]=true;continue;}if(!allowed.has(key)||Object.hasOwn(out,key)||!argv.length)fail('USAGE','Unknown, repeated or incomplete command option.');out[key]=argv.shift();}
  if(['--input','--project','--archive'].filter(k=>Object.hasOwn(out,k)).length>1)fail('USAGE','Select one input source.');
  if(Object.hasOwn(out,'--plan')&&(command!=='run'||out.tool!=='preview_material_routing'||!out['--archive']||!out['--plan']))fail('USAGE','Plan file is only supported with run preview_material_routing --archive.');
  if(Object.hasOwn(out,'--decision')&&(command!=='run'||out.tool!=='replay_material_decision'||!out['--archive']||!out['--decision']||Object.hasOwn(out,'--plan')))fail('USAGE','Decision file is only supported with run replay_material_decision --archive.');
  if(out['--locale']&&!['en','tr','de'].includes(out['--locale']))fail('USAGE','Invalid locale.');
  if(out['--format']&&(command!=='report'||!['json','html'].includes(out['--format'])))fail('USAGE','Format is supported only by report.');
  if(out['--timeout-ms']&&!/^\d+$/.test(out['--timeout-ms']))fail('USAGE','Invalid timeout.');
  out.timeout=out['--timeout-ms']===undefined?LIMITS.timeoutMs:Number(out['--timeout-ms']);
  if(out.timeout<1||out.timeout>30000)fail('USAGE','Timeout must be 1..30000 ms.');
  if(!['help','--help','-h','--version','catalog','schema','run','batch',...Object.keys(aliases)].includes(command))fail('USAGE','Unknown command.');
  if((command==='run'||command==='schema')&&!out.tool)fail('USAGE','A tool name is required.');
  if(['catalog','schema','help','--help','-h','--version'].includes(command)&&Object.keys(out).some(k=>k.startsWith('--')))fail('USAGE','This command takes no options.');
  if(command==='batch'&&(out['--project']||out['--archive']))fail('USAGE','Batch expects a JSON request array.');
  return out;
}
async function readBounded(path,max=LIMITS.inputBytes) {
  const before=await lstat(path);if(before.isSymbolicLink()||!before.isFile()||before.size>max)fail('FILE_INPUT','Input must be a bounded regular file.');
  const handle=await open(path,'r');try{const stat=await handle.stat();if(!stat.isFile()||stat.size>max||stat.ino!==before.ino||stat.dev!==before.dev)fail('FILE_INPUT','Input changed while opening.');const buffer=Buffer.alloc(max+1);let offset=0;while(offset<buffer.length){const {bytesRead}=await handle.read(buffer,offset,buffer.length-offset,null);if(bytesRead===0)break;offset+=bytesRead;}if(offset>max)fail('INPUT_LIMIT','Input file is too large.');return buffer.subarray(0,offset);}finally{await handle.close();}
}
const utf8=bytes=>{try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{fail('INVALID_JSON','Input must be valid UTF-8.');}};
async function stdin() {
  const chunks=[];let bytes=0;for await(const chunk of process.stdin){bytes+=chunk.length;if(bytes>LIMITS.inputBytes)fail('INPUT_LIMIT','Standard input is too large.');chunks.push(chunk);}return utf8(Buffer.concat(chunks));
}
async function input(options) {
  let value;
  if(options['--archive'])value={archiveBase64:(await readBounded(options['--archive'],1024*1024)).toString('base64')};
  else if(options['--project'])value={project:parseJson(utf8(await readBounded(options['--project'],1024*1024)))};
  else{const text=options['--input']&&options['--input']!=='-'?utf8(await readBounded(options['--input'])):process.stdin.isTTY?'':await stdin();value=text.trim()?parseJson(text):{};}
  if(options['--plan'])value.planBase64=(await readBounded(options['--plan'],512*1024)).toString('base64');
  if(options['--decision'])value.decisionBase64=(await readBounded(options['--decision'],512*1024)).toString('base64');
  if(options['--locale']&&value&&typeof value==='object'&&!Array.isArray(value))value.locale=options['--locale'];
  if(options['--format']&&value&&typeof value==='object'&&!Array.isArray(value))value.format=options['--format'];
  return checkedJson(value);
}
export const exitFor=status=>status==='READY'?0:status==='UNSUPPORTED'?3:status==='MISSING_INPUT'||status==='INVALID'?2:4;
async function writeNew(path,bytes) {const handle=await open(path,'wx',0o600);try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}}
export async function main(argv=process.argv.slice(2)) {
  let opts,result;
  try {
    opts=options([...argv]);
    if(['help','--help','-h'].includes(opts.command)){process.stdout.write(usage);return 0;}
    if(opts.command==='--version'){process.stdout.write(PACKAGE_VERSION+'\n');return 0;}
    if(opts.command==='catalog'){process.stdout.write(JSON.stringify((await facade()).catalog())+'\n');return 0;}
    if(opts.command==='schema'){const tool=(await facade()).listTools().find(t=>t.name===opts.tool);if(!tool)fail('USAGE','Unknown tool.');process.stdout.write(JSON.stringify(tool)+'\n');return 0;}
    const args=await input(opts);
    if(opts.command==='batch') {
      if(!Array.isArray(args)||args.length<1||args.length>LIMITS.batch)fail('USAGE','Batch requires 1..16 explicit {tool,args} objects.');
      const results=[];
      for(const job of args){if(!job||typeof job!=='object'||Object.keys(job).sort().join(',')!=='args,tool'||typeof job.tool!=='string')fail('USAGE','Invalid batch request.');try{results.push(await runToolBounded(job.tool,job.args,{timeoutMs:opts.timeout}));}catch(error){results.push(await failureResult(job.tool,error.code??'EXECUTION_ERROR',job.args?.locale));}}
      result={schemaVersion:'openenviro-batch-result-v1',status:results.every(r=>r.status==='READY')?'READY':'ERROR',results};
    }else{try{result=await runToolBounded(opts.tool,args,{timeoutMs:opts.timeout});}catch(error){result=await failureResult(opts.tool,error.code??'EXECUTION_ERROR',args?.locale);}}
    checkedJson(result,{maxBytes:LIMITS.outputBytes});
    const json=JSON.stringify(result)+'\n';
    const draft=opts.command==='export'&&opts['--allow-draft']&&result.status==='MISSING_INPUT'&&typeof result.data?.archiveBase64==='string';
    if(opts['--output']&&(result.status==='READY'||draft)) {
      let bytes=Buffer.from(json,'utf8');
      if(opts.command==='export'){if(typeof result.data?.archiveBase64!=='string')fail('EXECUTION_ERROR','Missing archive result.');bytes=Buffer.from(result.data.archiveBase64,'base64');}
      if(opts.command==='report'&&(opts['--format']??args.format)==='html'){if(typeof result.data?.html!=='string')fail('EXECUTION_ERROR','Missing HTML report.');bytes=Buffer.from(result.data.html,'utf8');}
      await writeNew(opts['--output'],bytes);
      if(draft)process.stderr.write('OpenEnviro: draft archive written; calculation incomplete.\n');
    }
    process.stdout.write(json);
    if(result.status!=='READY')process.stderr.write('OpenEnviro: '+result.status+'; see JSON issues.\n');
    return exitFor(result.status);
  }catch(error){const code=error?.code??'CLI_ERROR';process.stderr.write('OpenEnviro: '+code+'; '+(code==='USAGE'?usage:'operation did not complete.\n'));process.stdout.write(JSON.stringify(await failureResult(opts?.tool??'cli',String(code),opts?.['--locale']))+'\n');return 5;}
}
if(process.argv[1]&&await realpath(resolve(process.argv[1])).catch(()=>null)===fileURLToPath(import.meta.url))process.exitCode=await main();
