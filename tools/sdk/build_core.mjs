/** Build an ESM-only, dependency-free candidate SDK from the actual repository. Never publishes. */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync, realpathSync } from 'node:fs';
import { resolve, relative, join, sep, dirname, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
const [rootArg, outputArg] = process.argv.slice(2);
if (!rootArg || !outputArg) throw new Error('Usage: node tools/sdk/build_core.mjs ROOT EMPTY_OUTPUT');
const root = realpathSync(rootArg), output = resolve(outputArg), source = join(root,'packages/core/src');
if (existsSync(output)) throw new Error('Output must not exist');
const rel = relative(root,output);
if (!isAbsolute(rel) && !rel.startsWith('..'+sep) && rel !== '..') throw new Error('Output must be outside repository');
const require = createRequire(join(root,'apps/web/package.json'));
const ts = require('typescript');
// Subpath exports keep distinct model contracts separate and avoid ambiguous barrel names.
const required = ['wasteStream','population','waste','landfillWaste','landfillGasV2','landfillCapacity','cityScenario','checkedWaste'];
const optional = ['wasteAllocation','wasteCharacterization','wasteComposition','composition','fleet','fleetCollection','collectionFleet','fleetHcs','fleetScs','hcsFleet','scsFleet','fleetTransfer','collection','hcs','scs','transfer','transferStation','transferNetwork','fleetEconomics','compost','composting','compostMix','compostMaterials','compostConditioning','compostWindrow','windrowGeometry','windrowCapacity','compostAeration','compostFacility','windrow','landfillGeometry','landfillSizing','landfillScenario','landfillPhases','buswell','methane','methaneManagement','energyRecovery','climate','climateImpact','gasScenario','citySimulation','cityEngineering','scenarioComparison','populationCsv','populationCsvDraft','populationTemplates','localizedNumber','leachate','mrf','anaerobicDigestion','adMrfLink','adRecord','wasteToEnergy','wteRecord','thermalConversion','thermalRecord','facilityNetwork'];
for (const name of required) if(!existsSync(join(source,name+'.ts'))) throw new Error('Required engineering module missing: '+name);
const selected = [...new Set([...required,...optional.filter(name=>existsSync(join(source,name+'.ts')))])].sort();
const dest = join(output,'dist');
const roots = selected.map(name=>join(source,name+'.ts'));
const program=ts.createProgram(roots,{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,rootDir:source,outDir:dest,lib:['lib.es2023.d.ts','lib.dom.d.ts'],types:[],strict:true,declaration:true,declarationMap:false,sourceMap:false,rewriteRelativeImportExtensions:true,noEmitOnError:true,skipLibCheck:true});
const diagnostics=ts.getPreEmitDiagnostics(program);
if (diagnostics.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCurrentDirectory:()=>root,getCanonicalFileName:x=>x,getNewLine:()=> '\n'}));
mkdirSync(output,{recursive:true});
writeFileSync(join(output,'package.json'),'{"type":"module"}\n');
const emitted=program.emit();
if(emitted.emitSkipped||emitted.diagnostics.length) throw new Error('SDK compiler failed');
// Some TS releases retain .ts specifiers in declarations. Rewrite only parsed import/export/import-type literals,
// and add missing .js suffixes only where a corresponding emitted module exists.
function walk(dir) { return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]); }
for (const p of walk(dest)) {
  if(!p.endsWith('.js')&&!p.endsWith('.d.ts')) throw new Error('Unexpected compiler file: '+p);
  const code=readFileSync(p,'utf8'), ast=ts.createSourceFile(p,code,ts.ScriptTarget.Latest,true), edits=[];
  function check(n){
    if(!n||!ts.isStringLiteralLike(n)) throw new Error('Nonliteral module reference in '+p);
    let spec=n.text;
    if(!spec.startsWith('./')&&!spec.startsWith('../')) throw new Error('Unexpected external dependency: '+spec+' in '+p);
    spec=spec.replace(/\.ts$/,'.js');
    if(!spec.endsWith('.js')&&existsSync(resolve(dirname(p),spec+'.js'))) spec+='.js';
    const target=resolve(dirname(p),spec);
    if(!target.startsWith(dest+sep)||!spec.endsWith('.js')||!existsSync(target)) throw new Error('Unresolved emitted import: '+spec+' in '+p);
    if(spec!==n.text) edits.push([n.getStart(ast),n.getEnd(),JSON.stringify(spec)]);
  }
  function visit(n){
    if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)) {if(n.moduleSpecifier)check(n.moduleSpecifier);}
    if(ts.isImportTypeNode(n)&&ts.isLiteralTypeNode(n.argument)) check(n.argument.literal);
    if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword) check(n.arguments[0]);
    ts.forEachChild(n,visit);
  }
  visit(ast);
  let updated=code; for (const [a,b,s] of edits.sort((x,y)=>y[0]-x[0])) updated=updated.slice(0,a)+s+updated.slice(b);
  if(updated!==code)writeFileSync(p,updated);
}
// Expose the checked source dependency closure as subpaths, not arbitrary browser-only files.
const compiled=walk(dest).filter(p=>p.endsWith('.js')).map(p=>relative(dest,p).replaceAll(sep,'/').slice(0,-3)).sort();
const exportsMap={'.':{types:'./dist/index.d.ts',import:'./dist/index.js'}};
const docs=[];
for(const name of compiled){
  if(!/^[A-Za-z][A-Za-z0-9_/]*$/.test(name)||name.split('/').some(s=>s.startsWith('_'))||name==='index') continue;
  const p=join(dest,name+'.js');
  if(!existsSync(join(dest,name+'.d.ts')))throw new Error('Missing declaration '+name);
  const mod=await import(pathToFileURL(p).href);
  // Historical internal modules keep relative V1 imports. All public gas calls enter V2.
  if (name === 'landfillGas') continue;
  const publicName = name === 'landfillGasV2' ? 'landfillGas' : name;
  exportsMap['./'+publicName]={types:'./dist/'+name+'.d.ts',import:'./dist/'+name+'.js'};
  docs.push({module:publicName,exports:Object.keys(mod).sort()});
}
if(existsSync(join(dest,'index.js'))) throw new Error('Existing index module conflicts with SDK facade');
const facade="export { projectPopulation } from './population.js';\nexport { dailyWaste } from './waste.js';\n";
writeFileSync(join(dest,'index.js'),facade);writeFileSync(join(dest,'index.d.ts'),facade);
const packageJson={name:'@simplepuddin/openenviro-core',version:'0.1.0-alpha.1',description:'OpenEnviro environmental engineering calculation SDK (alpha)',type:'module',private:true,license:'MIT',author:{name:'Hikmet Emre Kurtbay',url:'https://github.com/SimplePuddin'},engines:{node:'>=24'},exports:exportsMap,types:'./dist/index.d.ts',files:['dist','LICENSE','README.md','API.json'],repository:{type:'git',url:'git+https://github.com/SimplePuddin/openenviro.git',directory:'packages/core'},homepage:'https://simplepuddin.github.io/openenviro/',bugs:{url:'https://github.com/SimplePuddin/openenviro/issues'}};
writeFileSync(join(output,'package.json'),JSON.stringify(packageJson,null,2)+'\n');
copyFileSync(join(root,'LICENSE'),join(output,'LICENSE'));
writeFileSync(join(output,'API.json'),JSON.stringify(docs,null,2)+'\n');
writeFileSync(join(output,'README.md'),`# OpenEnviro Core (Alpha)\n\nA dependency-free ESM engineering SDK. This is a local distribution candidate, not a claim of registry publication. Node 24+.\n\n\`import { dailyWaste, projectPopulation } from '@simplepuddin/openenviro-core';\`\n\nAdditional engineering model entry points: ${Object.keys(exportsMap).filter(x=>x!=='.').map(x=>'\n- `'+x+'`').join('')}\n\nSee API.json for runtime exports and dist/*.d.ts for signatures. Scientific screening only; no field validation or regulatory approval. See LICENSE for the project MIT license.\n`);
console.log('SDK compile and import PASS:',docs.length,'module subpaths');
