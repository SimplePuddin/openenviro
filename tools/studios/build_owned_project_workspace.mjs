/** Compile the accepted engines into a separate, offline own-project file.
 * Only Node file/CLI wrappers are omitted; source model identities remain unchanged. */
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderWorkbench} from '../ad/build_project_workbench.mjs';
import {compileStudios} from './compile_studios.mjs';
import {COMPOST_MODEL_FINGERPRINT} from '../facility/owned_compost.mjs';
import {DISPOSAL_MODEL_FINGERPRINT} from '../facility/owned_disposal.mjs';
import {RESIDUE_MODEL_FINGERPRINT} from '../facility/owned_residue.mjs';
const specs=[
 ['materialRouting','tools/studios/material-routing.mjs'],
 ['connectedMaterialEngine','tools/studios/connected-material-engine.mjs'],
 ['connectedMaterial','tools/facility/connected_material.mjs','async function inputFile('],
 ['terminalIntake','tools/facility/terminal_intake.mjs','async function inputFile('],
 ['ownedAd','tools/facility/owned_ad.mjs','async function inputFile('],
 ['ownedCompost','tools/facility/owned_compost.mjs','async function inputFile(',['modelPaths','hash','COMPOST_MODEL_FINGERPRINT'],COMPOST_MODEL_FINGERPRINT],
 ['ownedDisposal','tools/facility/owned_disposal.mjs','async function inputFile(',['paths','hash','DISPOSAL_MODEL_FINGERPRINT'],DISPOSAL_MODEL_FINGERPRINT],
 ['residueLedger','tools/facility/residue_ledger.mjs'],
 ['ownedResidue','tools/facility/owned_residue.mjs','export async function previewOwnedResidue(',['sha','RESIDUE_MODEL_FINGERPRINT'],RESIDUE_MODEL_FINGERPRINT],
 ['residueWorkspace','tools/studios/residue_workspace.mjs'],
];
const require=(x,m)=>{if(!x)throw Error(m);};
function replaceOnce(s,needle,value){require(s.split(needle).length===2,'Portable source anchor drift: '+needle);return s.replace(needle,()=>value);}
export const studio={name:'owned-project',roots:['materialArchive','projectArchiveFormat','mrf','mrfProjectIdentity','anaerobicDigestion','adIdentity','compostMix','compostAeration','wasteToEnergy','landfillCapacity'],render({root,ts,temp}){
 require(root===realpathSync(fileURLToPath(new URL('../..',import.meta.url))),'Build root must be the adapter source checkout');
 const read=p=>readFileSync(join(root,p),'utf8').replace(/\r\n/g,'\n');const names=new Map(specs.map(([n,p])=>[resolve(root,p),n]));
 for(const [name,path,tail,constants,fingerprint] of specs){let code=read(path);
  if(tail){require(code.split(tail).length===2,'CLI boundary drift: '+path);code=code.slice(0,code.indexOf(tail));}
  if(name==='residueWorkspace'){const engine=read('tools/facility/residue_ledger.mjs').replace(/^export /gm,'');code=replaceOnce(code,"const engine=readFileSync(new URL('../facility/residue_ledger.mjs',import.meta.url),'utf8').replace(/\\r\\n/g,'\\n').replace(/^export /gm,'');",'const engine='+JSON.stringify(engine)+';');}
  const ast=ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);require(!ast.parseDiagnostics.length,'Invalid adapter source '+path);const edits=[],found=new Set();
  for(const n of ast.statements){if(ts.isImportDeclaration(n)){const spec=n.moduleSpecifier.text;if(spec.startsWith('node:')){require(['node:fs','node:fs/promises','node:crypto','node:path','node:url'].includes(spec),'Unknown host dependency');edits.push([n.getStart(ast),n.end,'']);}else{const target=resolve(root,path,'..',spec),mapped=names.get(target);if(mapped)edits.push([n.moduleSpecifier.getStart(ast),n.moduleSpecifier.end,JSON.stringify('./'+mapped+'.js')]);else{const m=/^\.\.\/\.\.\/packages\/core\/src\/([A-Za-z][A-Za-z0-9]*)\.ts$/.exec(spec);require(m,'Unexpected adapter dependency '+spec);edits.push([n.moduleSpecifier.getStart(ast),n.moduleSpecifier.end,JSON.stringify('./'+m[1]+'.js')]);}}}
   else if(constants&&ts.isVariableStatement(n)){const declarations=n.declarationList.declarations;const matched=declarations.filter(d=>ts.isIdentifier(d.name)&&constants.includes(d.name.text));if(matched.length){require(matched.length===declarations.length,'Mixed portable declarations');for(const d of matched)found.add(d.name.text);const last=constants.at(-1);edits.push([n.getStart(ast),n.end,matched.some(d=>d.name.text===last)?'export const '+last+'='+JSON.stringify(fingerprint)+';':'']);}}
  }
  require(!constants||found.size===constants.length,'Model identity anchor drift: '+path);
  for(const [a,b,s] of edits.sort((x,y)=>y[0]-x[0]))code=code.slice(0,a)+s+code.slice(b);
  require(!/\b(?:readFileSync|createHash|lstat|writeFile|fileURLToPath)\s*\(|\bprocess\.argv|\bBuffer\./.test(code),'Host operation leaked: '+path);
  writeFileSync(join(temp,name+'.js'),code,{flag:'wx'});
 }
 const rendered=renderWorkbench({compiled:temp,template:read('tools/studios/owned-project-workspace.html'),controller:read('tools/studios/owned-project-controller.mjs'),examples:{scope:'NO_EMBEDDED_PROJECT_DATA'},ts});
 const bytes=Buffer.byteLength(rendered.html);require(bytes<=2*1024*1024,'Own-project workspace exceeds separate local 2 MiB limit');return {html:rendered.html,report:{status:'PASS',scope:'OWNED_PROJECT_OPTIONAL_OFFLINE_HTML',bytes,modules:rendered.modules,compiler:ts.version}};
}};
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url)){const [root,out,...extra]=process.argv.slice(2);require(root&&out&&!extra.length,'Usage: build_owned_project_workspace.mjs ROOT NEW_HTML');console.log(JSON.stringify(compileStudios(root,[[studio,out]])[0]));}
