/** Build a separate local application package; preserve the published SDK and all web assets. */
import {createRequire} from 'node:module';
import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync,copyFileSync,realpathSync,cpSync,chmodSync} from 'node:fs';
import {resolve,relative,join,sep,dirname,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const [rootArg,outputArg]=process.argv.slice(2);
if(!rootArg||!outputArg)throw new Error('Usage: node tools/connect/build.mjs ROOT EMPTY_OUTPUT');
const root=realpathSync(rootArg),requestedOutput=resolve(outputArg),app=join(root,'packages/connect'),core=join(root,'packages/core/src');
// Resolve existing ancestors before containment checks, including symlinked parents.
let ancestor=dirname(requestedOutput);while(!existsSync(ancestor)){const parent=dirname(ancestor);if(parent===ancestor)throw new Error('Output ancestor is unavailable.');ancestor=parent;}
const output=resolve(realpathSync(ancestor),relative(ancestor,requestedOutput));
if(existsSync(output))throw new Error('Output must not exist.');
const rel=relative(root,output);if(!isAbsolute(rel)&&!rel.startsWith('..'+sep)&&rel!=='..')throw new Error('Build output must be outside the repository.');
const ts=createRequire(join(root,'apps/web/package.json'))('typescript');
const sourceFiles=readdirSync(join(app,'src')).filter(n=>n.endsWith('.mjs')).sort();
const roots=new Set();
const sharedMaterial=readFileSync(join(root,'tools/studios/material-routing.mjs'),'utf8');
for(const match of sharedMaterial.matchAll(/from\s+['"]\.\.\/\.\.\/packages\/core\/src\/([A-Za-z0-9_/]+)\.ts['"]/g))roots.add(join(core,match[1]+'.ts'));
for(const name of sourceFiles){const text=readFileSync(join(app,'src',name),'utf8');for(const match of text.matchAll(/from\s+['"]\.\.\/\.\.\/core\/src\/([A-Za-z0-9_/]+)\.ts['"]/g))roots.add(join(core,match[1]+'.ts'));}
if(roots.size<8)throw new Error('Incomplete core application dependency roots.');
const dest=join(output,'dist'),coreDest=join(dest,'core');
const program=ts.createProgram([...roots],{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,rootDir:core,outDir:coreDest,lib:['lib.es2023.d.ts','lib.dom.d.ts'],types:[],strict:true,declaration:true,sourceMap:false,declarationMap:false,rewriteRelativeImportExtensions:true,noEmitOnError:true,skipLibCheck:true});
const diagnostics=ts.getPreEmitDiagnostics(program);if(diagnostics.length)throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCurrentDirectory:()=>root,getCanonicalFileName:x=>x,getNewLine:()=> '\n'}));
mkdirSync(dest,{recursive:true});const emitted=program.emit();if(emitted.emitSkipped||emitted.diagnostics.length)throw new Error('Application core compilation failed.');
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);
for(const path of walk(coreDest)){
  if(!path.endsWith('.js')&&!path.endsWith('.d.ts'))throw new Error('Unexpected compiler output.');
  const code=readFileSync(path,'utf8'),ast=ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true),edits=[];
  function check(n){if(!n||!ts.isStringLiteralLike(n))throw new Error('Nonliteral core dependency.');let spec=n.text;if(!spec.startsWith('./')&&!spec.startsWith('../'))throw new Error('Unexpected external core dependency: '+spec);spec=spec.replace(/\.ts$/,'.js');if(!spec.endsWith('.js')&&existsSync(resolve(dirname(path),spec+'.js')))spec+='.js';const target=resolve(dirname(path),spec);if(!target.startsWith(coreDest+sep)||!existsSync(target))throw new Error('Unresolved compiled dependency: '+spec);if(spec!==n.text)edits.push([n.getStart(ast),n.getEnd(),JSON.stringify(spec)]);}
  function visit(n){if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)){if(n.moduleSpecifier)check(n.moduleSpecifier);}if(ts.isImportTypeNode(n)&&ts.isLiteralTypeNode(n.argument))check(n.argument.literal);if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword)check(n.arguments[0]);ts.forEachChild(n,visit);}
  visit(ast);let result=code;for(const [a,b,s] of edits.sort((x,y)=>y[0]-x[0]))result=result.slice(0,a)+s+result.slice(b);writeFileSync(path,result);
}
for(const name of sourceFiles){const code=readFileSync(join(app,'src',name),'utf8').replace(/(['"])\.\.\/\.\.\/core\/src\/([A-Za-z0-9_/]+)\.ts\1/g,(_m,q,p)=>q+'./core/'+p+'.js'+q).replace("'../../../tools/studios/material-routing.mjs'","'./sharedMaterialRouting.mjs'").replace("'../../../tools/studios/material-decision.mjs'","'./sharedMaterialDecision.mjs'");writeFileSync(join(dest,name),code);if(name==='cli.mjs'||name==='mcp.mjs')chmodSync(join(dest,name),0o755);}
writeFileSync(join(dest,'sharedMaterialRouting.mjs'),sharedMaterial.replace(/(['"])\.\.\/\.\.\/packages\/core\/src\/([A-Za-z0-9_/]+)\.ts\1/g,(_m,q,p)=>q+'./core/'+p+'.js'+q));
copyFileSync(join(root,'tools/studios/material-decision.mjs'),join(dest,'sharedMaterialDecision.mjs'));
const pkg=JSON.parse(readFileSync(join(app,'package.json'),'utf8'));
pkg.files=['dist','README.md','LICENSE','TOOL_CATALOG.json','skill'];
pkg.exports={'.':'./dist/facade.mjs','./execution':'./dist/execution.mjs'};
delete pkg.devDependencies;delete pkg.scripts;
writeFileSync(join(output,'package.json'),JSON.stringify(pkg,null,2)+'\n');
copyFileSync(join(root,'LICENSE'),join(output,'LICENSE'));
copyFileSync(join(app,'README.md'),join(output,'README.md'));
const skill=join(root,'skills/openenviro');if(!existsSync(join(skill,'SKILL.md')))throw new Error('Repository Skill package is missing.');cpSync(skill,join(output,'skill'),{recursive:true,filter:path=>!path.includes('__pycache__')});
// npm pack bundles exactly the locked production dependency tree. No install hooks are executed.
// Some SDK packages intentionally hide package.json in exports; use the installed lockfile tree instead.
const lock=JSON.parse(readFileSync(join(app,'package-lock.json'),'utf8'));
for(const [path,meta] of Object.entries(lock.packages??{})){if(!path||meta.dev===true||!path.startsWith('node_modules/'))continue;if(!existsSync(join(app,path)))throw new Error('Locked production dependency is not installed: '+path);cpSync(join(app,path),join(output,path),{recursive:true,filter:path=>!path.includes(sep+'.cache'+sep)});}
const built=await import(pathToFileURL(join(dest,'facade.mjs')).href);
const Ajv2020=createRequire(join(output,'package.json'))('ajv/dist/2020.js').default;
const ajv=new Ajv2020({allErrors:true,strict:true,allowUnionTypes:true,validateFormats:false});
for(const tool of built.listTools()){ajv.compile(tool.inputSchema);ajv.compile(tool.outputSchema);}
ajv.compile(built.RESULT_SCHEMA);
// Fail the build even for an unused schema rejected by the actual MCP SDK.
const {AjvJsonSchemaValidator}=await import(pathToFileURL(createRequire(join(output,'package.json')).resolve('@modelcontextprotocol/server/validators/ajv')).href);
const sdkValidator=new AjvJsonSchemaValidator();
for(const tool of built.listTools()){
  const validate=sdkValidator.getValidator(tool.outputSchema);
  if(validate({}).valid!==false)throw Error('MCP schema accepted an empty envelope: '+tool.name);
}
writeFileSync(join(output,'TOOL_CATALOG.json'),JSON.stringify(built.catalog(),null,2)+'\n');
for(const name of [...sourceFiles,'sharedMaterialRouting.mjs','sharedMaterialDecision.mjs']){const result=spawnSync(process.execPath,['--check',join(dest,name)],{encoding:'utf8'});if(result.status!==0)throw new Error('Built module syntax failed: '+name+' '+result.stderr);}
console.log(JSON.stringify({status:'PASS',package:pkg.name,version:pkg.version,tools:built.listTools().map(t=>t.name),coreModules:walk(coreDest).filter(p=>p.endsWith('.js')).length,sourceFiles:sourceFiles.length,output}));
