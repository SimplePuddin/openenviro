/** Compile actual V5 replay modules into the existing portable import-map format. */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,relative,isAbsolute,sep,dirname,basename} from 'node:path';
import {renderWorkbench} from '../ad/build_project_workbench.mjs';
const [rootArg,outArg,...rest]=process.argv.slice(2);
if(!rootArg||!outArg||rest.length)throw Error('Usage: node tools/studios/build_material_routing.mjs ROOT NEW_HTML');
const root=realpathSync(rootArg),requested=resolve(outArg),output=join(realpathSync(dirname(requested)),basename(requested)),rel=relative(root,output);
if(existsSync(output)||!(isAbsolute(rel)||rel.startsWith('..'+sep)))throw Error('Output must be new and outside repository');
const ts=createRequire(join(root,'apps/web/package.json'))('typescript'),source=join(root,'packages/core/src'),temp=mkdtempSync(join(tmpdir(),'oe-material-'));
try{
 const program=ts.createProgram(['materialArchive','projectArchiveFormat'].map(n=>join(source,n+'.ts')),{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,rootDir:source,outDir:temp,lib:['lib.es2023.d.ts','lib.dom.d.ts'],types:[],strict:true,rewriteRelativeImportExtensions:true,noEmitOnError:true,skipLibCheck:true});
 const diagnostics=ts.getPreEmitDiagnostics(program);if(diagnostics.length)throw Error(ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCurrentDirectory:()=>root,getCanonicalFileName:x=>x,getNewLine:()=> '\n'}));if(program.emit().emitSkipped)throw Error('Material routing compilation failed');
 const read=path=>readFileSync(join(root,path),'utf8').replaceAll('\r\n','\n');
 const examples={archive:readFileSync(join(root,'data/material/material-analytic.openenviro')).toString('base64'),plan:JSON.parse(read('data/material/routing-analytic.plan.json')),license:read('LICENSE')};
 const result=renderWorkbench({compiled:temp,template:read('tools/studios/material-routing.html'),controller:read('tools/studios/material-routing.mjs')+'\n'+read('tools/studios/material-decision.mjs'),examples,ts});
 const bytes=Buffer.byteLength(result.html);if(bytes>1024*1024)throw Error('Optional material routing studio exceeds separate 1 MiB file limit');
 writeFileSync(output,result.html,{encoding:'utf8',flag:'wx'});console.log(JSON.stringify({status:'PASS',scope:'MATERIAL_ROUTING_OPTIONAL_OFFLINE_HTML',modules:result.modules,bytes}));
}finally{rmSync(temp,{recursive:true,force:true});}
