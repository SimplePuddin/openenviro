/** Extended local variant of the accepted material studio. Existing hosted bytes remain pinned. */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,relative,isAbsolute,sep,dirname,basename} from 'node:path';
import {renderWorkbench} from '../ad/build_project_workbench.mjs';
const [rootArg,outArg,...rest]=process.argv.slice(2);if(!rootArg||!outArg||rest.length)throw Error('Usage: node tools/studios/build_connected_workspace.mjs ROOT NEW_HTML');
const root=realpathSync(rootArg),requested=resolve(outArg),output=join(realpathSync(dirname(requested)),basename(requested)),rel=relative(root,output);
if(existsSync(output)||!(isAbsolute(rel)||rel.startsWith('..'+sep)))throw Error('Output must be new and outside repository');
const ts=createRequire(join(root,'apps/web/package.json'))('typescript'),source=join(root,'packages/core/src'),temp=mkdtempSync(join(tmpdir(),'oe-connected-'));
try{
 const program=ts.createProgram(['materialArchive','projectArchiveFormat','mrf','mrfProjectIdentity'].map(n=>join(source,n+'.ts')),{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,rootDir:source,outDir:temp,lib:['lib.es2023.d.ts','lib.dom.d.ts'],types:[],strict:true,rewriteRelativeImportExtensions:true,noEmitOnError:true,skipLibCheck:true});
 const diagnostics=ts.getPreEmitDiagnostics(program);if(diagnostics.length)throw Error(ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCurrentDirectory:()=>root,getCanonicalFileName:x=>x,getNewLine:()=> '\n'}));if(program.emit().emitSkipped)throw Error('Connected workspace compilation failed');
 const read=path=>readFileSync(join(root,path),'utf8').replaceAll('\r\n','\n');
 const examples={archive:readFileSync(join(root,'data/material/material-analytic.openenviro')).toString('base64'),plan:JSON.parse(read('data/material/routing-analytic.plan.json')),connected:JSON.parse(read('data/material/connected-mrf-analytic.plan.json')),license:read('LICENSE')};
 let template=read('tools/studios/material-routing.html');const edit=(needle,value)=>{if(template.split(needle).length!==2)throw Error('Template anchor drift: '+needle);template=template.replace(needle,()=>value);};
 edit('<title>Material routing | OpenEnviro</title>','<title>Connected material workspace | OpenEnviro</title>');
 edit('</style>','.network-facility{border-top:2px solid var(--accent);padding:18px 0;margin:20px 0}.network-stage{border:1px solid var(--line);padding:clamp(10px,3vw,20px);margin:12px 0;border-radius:8px}.network-stage h4,#networkFlow h4,#networkLedger h4{font-size:1rem;margin:0 0 12px}.network-product{padding:0 0 12px;border-bottom:1px solid var(--line);margin-bottom:12px}.network-product fieldset{border:0;margin:0 0 12px;padding:0}.network-check{display:flex;align-items:center;gap:8px;min-height:44px}.network-check input{width:44px;height:44px;flex:0 0 44px}.network-link{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 12px;padding:10px 0;border-bottom:1px solid var(--line)}.network-link .bar{grid-column:1/-1}.network-link strong{font-variant-numeric:tabular-nums}.network-stage>.grid{margin:10px 0}@media(max-width:520px){.network-link{grid-template-columns:1fr}}\n</style>');
 edit('<footer>',read('tools/studios/connected-workspace.html')+'\n<footer>');
 edit('compareMaterialPlans,replayMaterialDecision} from', 'compareMaterialPlans,replayMaterialDecision,inspectConnected,previewConnected,createConnectedEditor} from');
 edit('function invalidate(){','function invalidate(){networkReset();');
 edit("$('downloadPlan').disabled=$('downloadReport').disabled=false;}","$('downloadPlan').disabled=$('downloadReport').disabled=false;networkAvailable();}");
 edit('busy=false;controls();renderComparison();','busy=false;controls();renderComparison();networkRender();');
 edit('setDecisionMessage(decisionMessage,decisionDetail);}', 'setDecisionMessage(decisionMessage,decisionDetail);networkRender();}');
 edit("$('lang').addEventListener('change',localize);",read('tools/studios/connected-workspace-ui.mjs')+"\n$('lang').addEventListener('change',localize);");
 const controller=['material-routing.mjs','material-decision.mjs','connected-material-engine.mjs','connected-material-editor.mjs'].map(n=>read('tools/studios/'+n)).join('\n')+`\nimport {calculateMrf} from '../../packages/core/src/mrf.ts';\nimport {MRF_PROJECT_MODEL_FINGERPRINT} from '../../packages/core/src/mrfProjectIdentity.ts';\nexport const {inspectConnected,previewConnected}=createConnectedMaterialEngine({previewRouting,readProjectJson,projectSha256,calculateMrf,MRF_PROJECT_MODEL_FINGERPRINT});\n`;
 const result=renderWorkbench({compiled:temp,template,controller,examples,ts});const bytes=Buffer.byteLength(result.html);if(bytes>1024*1024)throw Error('Connected workspace exceeds separate 1 MiB limit');writeFileSync(output,result.html,{encoding:'utf8',flag:'wx'});console.log(JSON.stringify({status:'PASS',scope:'CONNECTED_MATERIAL_OPTIONAL_OFFLINE_HTML',modules:result.modules,bytes,compiler:ts.version}));
}finally{rmSync(temp,{recursive:true,force:true});}
