/** Reuse the accepted standalone AD compiler/import-map renderer. No PWA changes. */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,relative,isAbsolute,sep,dirname,basename} from 'node:path';
import {renderWorkbench} from '../ad/build_project_workbench.mjs';
const [rootArg,outArg,...rest]=process.argv.slice(2);
if(!rootArg||!outArg||rest.length)throw Error('Usage: node tools/studios/build_city_thermal.mjs ROOT NEW_HTML');
const root=realpathSync(rootArg),requested=resolve(outArg),output=join(realpathSync(dirname(requested)),basename(requested)),rel=relative(root,output);
if(existsSync(output)||!(isAbsolute(rel)||rel.startsWith('..'+sep)))throw Error('Output must be new and outside repository');
const ts=createRequire(join(root,'apps/web/package.json'))('typescript'),source=join(root,'packages/core/src'),temp=mkdtempSync(join(tmpdir(),'oe-city-thermal-'));
try{
 const required=['cityThermalAlternative','projectArchive','thermalRecord'];
 const program=ts.createProgram(required.map(n=>join(source,n+'.ts')),{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,rootDir:source,outDir:temp,lib:['lib.es2023.d.ts','lib.dom.d.ts'],types:[],strict:true,rewriteRelativeImportExtensions:true,noEmitOnError:true,skipLibCheck:true});
 const diagnostics=ts.getPreEmitDiagnostics(program);if(diagnostics.length)throw Error(ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCurrentDirectory:()=>root,getCanonicalFileName:x=>x,getNewLine:()=> '\n'}));if(program.emit().emitSkipped)throw Error('City thermal compilation failed');
 const read=path=>readFileSync(join(root,path),'utf8').replaceAll('\r\n','\n');
 const city=JSON.parse(read('data/projects/synthetic-medium.json'));city.title='Synthetic city / 10,000 people';city.location.city='Synthetic city';
 for(const [k,v] of Object.entries({baseYear:2030,startYear:2030,endYear:2034,designYear:2030,basePopulation:10000,baseWasteRate:1,annualPopulationGrowth:0,annualWasteRateGrowth:0,recyclingFraction:.2,compostFractionOfResidual:.5,compostRejectFraction:.25,daysInYear:365}))city.parameters[k].value=v;
 const vectors=JSON.parse(read('docs/models/thermal-reference-vectors.json')).vectors;
 const examples={city,pyrolysis:vectors.find(v=>v.id==='pyrolysis-wet-capacity'),gasification:vectors.find(v=>v.id==='gasification-one-kmol-steam'),license:read('LICENSE')};
 const result=renderWorkbench({compiled:temp,template:read('tools/studios/city-thermal.html'),controller:read('tools/studios/city-thermal.mjs'),examples,ts});
 const bytes=Buffer.byteLength(result.html);if(bytes>1024*1024)throw Error('Optional city thermal studio exceeds separate 1 MiB file limit');
 writeFileSync(output,result.html,{encoding:'utf8',flag:'wx'});console.log(JSON.stringify({status:'PASS',scope:'CITY_THERMAL_OPTIONAL_OFFLINE_HTML',modules:result.modules,bytes}));
}finally{rmSync(temp,{recursive:true,force:true});}
