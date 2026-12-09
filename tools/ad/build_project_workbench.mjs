/** Compile the actual project graph and produce a single offline V8 HTML file.
 * No main PWA files, service worker, registry package or storage keys are touched. */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,relative,isAbsolute,sep,dirname,basename} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const safeJson=x=>JSON.stringify(x).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
const required=['adProject','adArchive','mrfProject','mrfProjectValidation','projectArchiveFormat'];
function check(ok,msg){if(!ok)throw Error(msg);}
export function renderWorkbench({compiled,template,controller,examples,ts}){
 const dir=realpathSync(compiled),imports=Object.create(null),modules=new Map(),active=new Set();
 function rewrite(code,name,dependency){
  const ast=ts.createSourceFile(name,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),edits=[];
  check(ast.parseDiagnostics.length===0,'Invalid emitted JavaScript: '+name);
  function visit(node){let literal=null;if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier)literal=node.moduleSpecifier;
   if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword)throw Error('Unexpected dynamic dependency: '+name);
   if(literal){check(ts.isStringLiteralLike(literal),'Nonliteral dependency');const id=dependency(literal.text);edits.push([literal.getStart(ast),literal.getEnd(),JSON.stringify(id)]);}
   ts.forEachChild(node,visit);
  }visit(ast);let s=code;for(const [a,b,v] of edits.sort((x,y)=>y[0]-x[0]))s=s.slice(0,a)+v+s.slice(b);return s;
 }
 function visitModule(name){check(/^[A-Za-z][A-Za-z0-9]*$/.test(name),'Unexpected module name');if(modules.has(name)||active.has(name))return;active.add(name);
  const p=join(dir,name+'.js');check(existsSync(p)&&dirname(realpathSync(p))===dir,'Missing or linked module '+name);
  const code=rewrite(readFileSync(p,'utf8'),name+'.js',spec=>{const m=/^\.\/([A-Za-z][A-Za-z0-9]*)(?:\.js|\.ts)?$/.exec(spec);check(m,'Unexpected core dependency '+spec);visitModule(m[1]);return 'oe/'+m[1];});modules.set(name,code);active.delete(name);
 }
 const rewritten=rewrite(controller,'workbench.mjs',spec=>{const m=/^\.\.\/\.\.\/packages\/core\/src\/([A-Za-z][A-Za-z0-9]*)\.ts$/.exec(spec);check(m,'Unexpected workbench dependency '+spec);visitModule(m[1]);return 'oe/'+m[1];});
 modules.set('workbench',rewritten);for(const name of [...modules.keys()].sort())imports['oe/'+name]='data:text/javascript;base64,'+Buffer.from(modules.get(name),'utf8').toString('base64');
 let html=template;for(const [key,value] of [['@@IMPORTMAP@@',safeJson({imports})],['@@EXAMPLES@@',safeJson(examples)]]){check(html.split(key).length===2,'Template token drift: '+key);html=html.replace(key,value);}
 check(Buffer.byteLength(html,'utf8')<=2*1024*1024,'V8 standalone HTML exceeds 2 MiB');return {html,modules:modules.size};
}
async function main(){
 const [rootArg,outArg,...rest]=process.argv.slice(2);check(rootArg&&outArg&&!rest.length,'Usage: node tools/ad/build_project_workbench.mjs ROOT NEW_HTML');
 const root=realpathSync(rootArg),requested=resolve(outArg),output=join(realpathSync(dirname(requested)),basename(requested)),rel=relative(root,output);check(!existsSync(output)&&(isAbsolute(rel)||rel.startsWith('..'+sep)),'Output must be new and outside repository');
 const ts=createRequire(join(root,'apps/web/package.json'))('typescript'),source=join(root,'packages/core/src'),temp=mkdtempSync(join(tmpdir(),'oe-v8-'));
 try{const program=ts.createProgram(required.map(n=>join(source,n+'.ts')),{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,rootDir:source,outDir:temp,lib:['lib.es2023.d.ts','lib.dom.d.ts'],types:[],strict:true,rewriteRelativeImportExtensions:true,noEmitOnError:true,skipLibCheck:true});const diagnostics=ts.getPreEmitDiagnostics(program);check(!diagnostics.length,ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCurrentDirectory:()=>root,getCanonicalFileName:x=>x,getNewLine:()=> '\n'}));check(!program.emit().emitSkipped,'V8 compilation failed');
 const {adProjectVectors}=await import(pathToFileURL(join(root,'tools/projects/ad_project_vectors.mjs')).href),cases=adProjectVectors(),examples={manual:cases.find(v=>v.id==='manual').document,linked:cases.find(v=>v.id==='linked-reject').document};
 const result=renderWorkbench({compiled:temp,template:readFileSync(join(root,'tools/ad/project-workbench-template.html'),'utf8'),controller:readFileSync(join(root,'tools/ad/project-workbench.mjs'),'utf8'),examples,ts});writeFileSync(output,result.html,{encoding:'utf8',flag:'wx'});console.log(JSON.stringify({status:'PASS',scope:'V8_STANDALONE_WORKBENCH',modules:result.modules,bytes:Buffer.byteLength(result.html)}));
 }finally{rmSync(temp,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(String(e));process.exitCode=1;});
