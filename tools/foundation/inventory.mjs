/** Source-level inventory, not semantic equivalence, dependency certification or a license verdict. */
import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync, existsSync, writeFileSync, realpathSync } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const marker=/\bsakarya\b|sakarya|\bENVE\s*307\b/i;
const classify=p=>p.startsWith('packages/core/tests/')||/\/tests\/|\.test\.|\.spec\./.test(p)?'REGRESSION_REVIEW_LEAD':p.startsWith('docs/')||/\.md$/.test(p)?'DOCUMENTATION_REVIEW_LEAD':p.startsWith('apps/web/')?'UI_OR_ASSET_REVIEW_LEAD':p.startsWith('packages/')?'MODEL_OR_DATA_REVIEW_LEAD':'OTHER_REVIEW_LEAD';
const lineAt=(sf,node)=>sf.getLineAndCharacterOfPosition(node.getStart(sf)).line+1;
const clip=s=>s.replace(/\s+/g,' ').slice(0,220);
export function inspectTs(ts,path,source){
 const sf=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,path.endsWith('.tsx')?ts.ScriptKind.TSX:undefined);
 const imports=[],exports=[],controls=[],state=[],storage=[],routes=[],defaults=[];
 const add=(arr,node,info)=>arr.push({line:lineAt(sf,node),...info});
 const literal=n=>n&&ts.isStringLiteralLike(n)?n.text:null;
 const visit=n=>{
   if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)){
      const target=literal(n.moduleSpecifier);if(target!==null)add(imports,n,{target,kind:n.isTypeOnly||n.importClause?.isTypeOnly?'type-only':'static'});
      if(ts.isExportDeclaration(n))add(exports,n,{kind:'re-export',signature:clip(n.getText(sf))});
   }
   if(ts.canHaveModifiers(n)&&ts.getModifiers(n)?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)&&!ts.isExportDeclaration(n)){
      const name=n.name?.getText(sf)??(ts.isVariableStatement(n)?n.declarationList.declarations.map(d=>d.name.getText(sf)).join(', '):'default/anonymous');
      const signature=ts.isFunctionDeclaration(n)?clip(n.getText(sf).split('{')[0]):undefined;
      add(exports,n,{kind:ts.SyntaxKind[n.kind],name,...(signature?{signature}:{})});
   }
   if(ts.isCallExpression(n)){
      const call=n.expression.getText(sf);
      if(n.expression.kind===ts.SyntaxKind.ImportKeyword)add(imports,n,{target:literal(n.arguments[0]),kind:'dynamic'});
      if(/(?:^|\.)(useState|useReducer)$/.test(call))add(state,n,{initializer:n.arguments.length?clip(n.arguments[0].getText(sf)):'',call});
      if(/(?:^|\.)(localStorage|sessionStorage)\.(getItem|setItem|removeItem|clear)$/.test(call))add(storage,n,{call,key:literal(n.arguments[0]),expression:n.arguments[0]?clip(n.arguments[0].getText(sf)):null});
   }
   if(ts.isVariableDeclaration(n)&&n.initializer&&/sakarya|default|preset|initial|reference/i.test(n.name.getText(sf)))add(defaults,n,{name:clip(n.name.getText(sf)),initializer:clip(n.initializer.getText(sf))});
   if(ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n)){
      const tag=n.tagName.getText(sf), attrs=Object.fromEntries(n.attributes.properties.filter(ts.isJsxAttribute).map(a=>[a.name.getText(sf),a.initializer?clip(a.initializer.getText(sf)):'true']));
      if(/^(input|select|textarea|LocalizedNumberInput)$/.test(tag)||/Input$/.test(tag))add(controls,n,{tag,attributes:Object.fromEntries(Object.entries(attrs).filter(([k])=>/^(id|name|type|value|defaultValue|min|max|step|onChange|onValueChange|aria-label|aria-describedby)$/.test(k)))});
      if(attrs.id||attrs.href||attrs['data-oe-page'])add(routes,n,{tag,id:attrs.id??null,href:attrs.href??null,page:attrs['data-oe-page']??null});
   }
   ts.forEachChild(n,visit);
 };
 visit(sf);
 return {path,imports,exports,controls,state,storage,routes,defaults,parseDiagnostics:sf.parseDiagnostics.map(d=>({code:d.code,line:sf.getLineAndCharacterOfPosition(d.start??0).line+1}))};
}
export function cycles(graph){
 const seen=new Set(), stack=[], active=new Set(), out=new Set();
 function visit(n){if(active.has(n)){const loop=stack.slice(stack.indexOf(n));const canonical=loop.map((_,i)=>[...loop.slice(i),...loop.slice(0,i)].join(' -> ')).sort()[0];out.add(canonical);return;}if(seen.has(n))return;seen.add(n);active.add(n);stack.push(n);for(const m of graph.get(n)??[])visit(m);stack.pop();active.delete(n);}
 for(const n of [...graph.keys()].sort())visit(n);return [...out].sort();
}
export function scan(root,ts){
 root=realpathSync(root);const tracked=execFileSync('git',['ls-files','-z'],{cwd:root,maxBuffer:16*1024*1024}).toString('utf8').split('\0').filter(Boolean).sort();
 if(new Set(tracked).size!==tracked.length)throw Error('Duplicate tracked paths (unmerged index?)');
 const files=[],source=[],references=[],configs=[];const trackedSet=new Set(tracked);
 for(const p of tracked){
   const absolute=resolve(root,p);if(!absolute.startsWith(root+sep))throw Error('Unsafe tracked path: '+p);const st=lstatSync(absolute);if(!st.isFile()||st.isSymbolicLink()||realpathSync(absolute)!==absolute)throw Error('Non-regular tracked path: '+p);
   files.push({path:p,bytes:st.size});
   if(/(?:^|\/)(?:package\.json|package-lock\.json|pnpm-workspace\.yaml|pyproject\.toml|tsconfig[^/]*\.json|vite\.config\.[^/]+)$/.test(p)||p.startsWith('.github/workflows/'))configs.push(p);
   if(st.size>4*1024*1024||!/\.(?:tsx?|mjs|js|jsx|py|md|txt|csv|json|html|css|ya?ml|toml|cff)$/i.test(p))continue;
   const s=readFileSync(absolute,'utf8');
   for(const [i,l] of s.split(/\r?\n/).entries())if(marker.test(l))references.push({path:p,line:i+1,kind:classify(p)});
   if(/\.(?:tsx?|mjs|js|jsx)$/.test(p)&&!p.endsWith('.d.ts'))source.push(inspectTs(ts,p,s));
 }
 const graph=new Map(source.map(x=>[x.path,[]]));const unresolved=[],coreToApp=[];
 for(const f of source)for(const i of f.imports){
   if(i.target===null){unresolved.push({path:f.path,...i});continue;}
   if(!i.target.startsWith('.'))continue;
   const b=relative(root,resolve(root,dirname(f.path),i.target)).split(sep).join('/');
   const candidates=[b,...['.ts','.tsx','.js','.mjs','.jsx','.json','.css'].map(e=>b+e),...['index.ts','index.tsx','index.js'].map(e=>b+'/'+e)];
   const target=candidates.find(p=>trackedSet.has(p));if(!target){unresolved.push({path:f.path,...i});continue;}
   if(f.path.startsWith('packages/core/src/')&&target.startsWith('apps/'))coreToApp.push({path:f.path,target,line:i.line});
   if(i.kind!=='type-only'&&graph.has(target))graph.get(f.path).push(target);
 }
 const productionGraph=new Map([...graph].filter(([p])=>p.startsWith('packages/core/src/')||p.startsWith('apps/web/src/')).map(([p,links])=>[p,links.filter(l=>l.startsWith('packages/core/src/')||l.startsWith('apps/web/src/'))]));
 return {schemaVersion:1,status:'STATIC_REVIEW_INVENTORY',notice:'Tracked working tree only. AST and string matches are review leads; runtime-resolved imports, computed storage keys, generated controls, binary assets, units and scientific equivalence need additional review. No license decision.',files,configs,source,references,unresolved,coreToApp,cycleWitnesses:cycles(productionGraph),binarySpreadsheetPaths:files.filter(x=>/\.xlsx?$/i.test(x.path)).map(x=>x.path),summary:{trackedFiles:files.length,tsJsFiles:source.length,uiControls:source.reduce((n,f)=>n+f.controls.length,0),stateInitializers:source.reduce((n,f)=>n+f.state.length,0),storageCalls:source.reduce((n,f)=>n+f.storage.length,0),referenceLeads:references.length}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(process.argv.length!==4)throw Error('Usage: node inventory.mjs ROOT NEW_JSON');
 const root=realpathSync(process.argv[2]),out=resolve(process.argv[3]);if(out===root||out.startsWith(root+sep)||existsSync(out))throw Error('Use new evidence file outside repository');
 const ts=createRequire(resolve(root,'apps/web/package.json'))('typescript');
 const report=scan(root,ts);writeFileSync(out,JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flag:'wx'});console.log('FOUNDATION INVENTORY:',JSON.stringify(report.summary));
}
