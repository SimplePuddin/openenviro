import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from '../../../apps/web/node_modules/typescript/lib/typescript.js';
import {CATALOG_DECODER_MODULE,catalogDecoderModule} from '../../../apps/web/build/presentationCatalogCodec.mjs';
import {PRESENTATION_COPY_TABLES,compilePresentationCopies} from '../../../apps/web/build/presentationCopyTransform.mjs';
import {compilePresentationAssets} from '../../../apps/web/build/compactPresentationAssets.mjs';
import {INLINE_TRANSLATION_COMPONENTS,compileInlineTranslations} from '../../../apps/web/build/inlineTranslationTransform.mjs';
import {compilePresentationProse} from '../../../apps/web/build/presentationLiteralTransform.mjs';
import {PRESENTATION_GROUP_PREFIX,PRESENTATION_COPY_GROUPS,PRESENTATION_EXTRA_COPY_TABLES,createGroupedPresentationCopies} from '../../../apps/web/build/groupedPresentationCopyTransform.mjs';

const root=new URL('../../../',import.meta.url);
const pathFor=(relative:string)=>fileURLToPath(new URL(relative,root));
const read=(relative:string)=>readFileSync(pathFor(relative),'utf8');
const allPaths=Object.values(PRESENTATION_COPY_GROUPS).flat();
const sources=new Map(allPaths.map(path=>[path,read(path)]));
const allowlist={...PRESENTATION_COPY_TABLES,...PRESENTATION_EXTRA_COPY_TABLES};
const groups=createGroupedPresentationCopies({readSource:path=>sources.get(path)!});
const dataUrl=(code:string)=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const decoderUrl=dataUrl(catalogDecoderModule());
const moduleUrl=(source:string,id:string,overrides:Record<string,string>={})=>{
  let code=ts.transpileModule(source,{fileName:id,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const file=ts.createSourceFile(id,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),edits:{start:number;end:number;text:string}[]=[];
  for(const statement of file.statements)if(ts.isImportDeclaration(statement)&&ts.isStringLiteral(statement.moduleSpecifier)){
    const name=statement.moduleSpecifier.text,url=name===CATALOG_DECODER_MODULE?decoderUrl:overrides[name];
    assert.ok(url,'Only explicit generated imports are evaluated: '+name);
    edits.push({start:statement.moduleSpecifier.getStart(file),end:statement.moduleSpecifier.end,text:JSON.stringify(url)});
  }
  for(const edit of edits.reverse())code=code.slice(0,edit.start)+edit.text+code.slice(edit.end);
  return dataUrl(code);
};
const overrides=Object.fromEntries(Object.keys(PRESENTATION_COPY_GROUPS).map(group=>{const id=PRESENTATION_GROUP_PREFIX+group;return [id,moduleUrl(groups.load(id)!,group+'.ts')]}));
const entryPath='apps/web/src/projectEntryCopy.ts';
const entryModule=(packed:boolean)=>moduleUrl(packed?groups.transform(sources.get(entryPath)!,entryPath)!.code:sources.get(entryPath)!,entryPath,overrides);
const evaluate=(source:string,id:string,packed=false)=>import(moduleUrl(source,id,id==='apps/web/src/guidedProjectCopy.ts'?{...overrides,'./projectEntryCopy.ts':entryModule(packed)}:overrides));
const fileFor=(source:string,id:string)=>ts.createSourceFile(id,source,ts.ScriptTarget.Latest,true,id.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
// Evaluate only the authored data declarations and generated data imports, never
// component hooks or JSX. The normal browser gate exercises their real UI use.
function dataDeclarations(source:string,id:string,names:readonly string[]){
  const file=fileFor(source,id),parts:string[]=[];
  for(const statement of file.statements){
    if(ts.isImportDeclaration(statement)&&ts.isStringLiteral(statement.moduleSpecifier)&&(statement.moduleSpecifier.text.startsWith('virtual:openenviro-presentation-')||statement.moduleSpecifier.text==='./projectEntryCopy.ts'))parts.push(statement.getText(file));
    if(ts.isVariableStatement(statement))for(const declaration of statement.declarationList.declarations){
      if(ts.isIdentifier(declaration.name)&&declaration.initializer&&(names.includes(declaration.name.text)||declaration.name.text.startsWith('__oePresentationCopies')||declaration.name.text.startsWith('__oeTranslationTriples')))parts.push('const '+declaration.name.text+'='+declaration.initializer.getText(file)+';');
    }
  }
  return parts.join('\n');
}
function argumentsOf(source:string,id:string,packed:boolean){
  const file=fileFor(source,id),values:string[]=[];
  const visit=(node:ts.Node)=>{
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='t'){
      const literal=node.arguments.length===3&&node.arguments.every(x=>ts.isStringLiteral(x)||ts.isNoSubstitutionTemplateLiteral(x));
      const generated=node.arguments.length===1&&ts.isSpreadElement(node.arguments[0])&&node.arguments[0].expression.getText(file).startsWith('__oeTranslationTriples');
      if(packed?generated:literal)values.push('['+node.arguments.map(x=>x.getText(file)).join(',')+']');
    }
    ts.forEachChild(node,visit);
  };
  visit(file);
  return values;
}

test('grouped data preserves every authored string, array, field order and partial table reference',async()=>{
  let tables=0;
  for(const relative of allPaths){
    const names=allowlist[relative]??[];if(!names.length)continue;
    const source=sources.get(relative)!,packed=groups.transform(source,pathFor(relative));assert.ok(packed,relative);
    const expose='\nexport const values={'+names.join(',')+'};';
    const original=await evaluate(dataDeclarations(source,relative,names)+expose,relative);
    const actual=await evaluate(dataDeclarations(packed.code,relative,names)+expose,relative,true);
    assert.deepEqual(actual.values,original.values,relative);
    assert.equal(JSON.stringify(actual.values),JSON.stringify(original.values),relative+' key and array order');
    for(const name of names)assert.equal(Object.getPrototypeOf(actual.values[name]),Object.getPrototypeOf(original.values[name]),relative+' '+name);
    tables+=names.length;
  }
  assert.ok(tables>=29,'All grouped catalog and component data is exercised');
});

test('all packed inline EN/TR/DE arguments equal the originals at every current call site',async()=>{
  let count=0;
  for(const name of INLINE_TRANSLATION_COMPONENTS){
    const relative='apps/web/src/components/'+name+'.tsx',source=read(relative);
    const packed=groups.transform(source,pathFor(relative))??compileInlineTranslations(source,pathFor(relative));assert.ok(packed,name);
    const expected=argumentsOf(source,relative,false),actual=argumentsOf(packed.code,relative,true);
    assert.equal(actual.length,expected.length,name);
    const original=await evaluate('export const values=['+expected.join(',')+'];',relative);
    const transformed=await evaluate(dataDeclarations(packed.code,relative,[])+'\nexport const values=['+actual.join(',')+'];',relative);
    assert.deepEqual(transformed.values,original.values,name);
    count+=actual.length;
  }
  assert.ok(count>=230,'The full current inline translation set is covered');
});

test('startup and lazy presentation groups are distinct and introduce only the existing decoder dependency',()=>{
  assert.equal(new Set(allPaths).size,allPaths.length);
  assert.deepEqual(Object.keys(PRESENTATION_COPY_GROUPS),['startup','engineering','policy','academy','water','mrf','ad','wte','report','sensitivity','project']);
  assert.deepEqual(PRESENTATION_COPY_GROUPS.wte,['apps/web/src/wteCopy.ts','apps/web/src/thermalCopy.ts']);
  assert.deepEqual(PRESENTATION_COPY_GROUPS.project,['apps/web/src/guidedProjectCopy.ts','apps/web/src/projectWorkspaceCopy.ts']);
  for(const name of PRESENTATION_COPY_GROUPS.project)assert.ok(!PRESENTATION_COPY_GROUPS.startup.includes(name),name);
  assert.ok(!PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/thermalCopy.ts'));
  assert.ok(!PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/wteCopy.ts'));
  assert.ok(PRESENTATION_COPY_GROUPS.ad.includes('apps/web/src/adWorkspaceCopy.ts'));
  assert.ok(!PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/adWorkspaceCopy.ts'));
  assert.ok(PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/components/AdLabEntry.tsx'));
  assert.ok(PRESENTATION_COPY_GROUPS.mrf.includes('apps/web/src/mrfCopy.ts'));
  assert.ok(!PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/mrfCopy.ts'));
  assert.ok(!PRESENTATION_COPY_GROUPS.engineering.includes('apps/web/src/mrfCopy.ts'));
  assert.ok(PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/components/MrfLabEntry.tsx'));
  assert.ok(PRESENTATION_COPY_GROUPS.water.includes('apps/web/src/waterCopy.ts'));
  assert.ok(!PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/waterCopy.ts'));
  assert.ok(!PRESENTATION_COPY_GROUPS.engineering.includes('apps/web/src/waterCopy.ts'));
  assert.ok(PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/transportWorkspaceCopy.ts'));
  assert.ok(PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/materialsLabCopy.ts'));
  assert.ok(PRESENTATION_COPY_GROUPS.engineering.includes('apps/web/src/materialsWorkspaceCopy.ts'));
  assert.ok(!PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/materialsWorkspaceCopy.ts'));
  assert.ok(PRESENTATION_COPY_GROUPS.academy.includes('packages/core/src/academyCatalog.ts'));
  assert.ok(!PRESENTATION_COPY_GROUPS.startup.includes('apps/web/src/operationsWorkspaceCopy.ts'));
  for(const name of [...PRESENTATION_COPY_GROUPS.report,...PRESENTATION_COPY_GROUPS.sensitivity])assert.ok(!PRESENTATION_COPY_GROUPS.startup.includes(name),name);
  for(const [group,paths] of Object.entries(PRESENTATION_COPY_GROUPS)){
    const id=PRESENTATION_GROUP_PREFIX+group;assert.ok(groups.has(id));
    const file=fileFor(groups.load(id)!,group+'.ts');
    const imports=file.statements.filter(ts.isImportDeclaration).map(x=>(x.moduleSpecifier as ts.StringLiteral).text);
    assert.deepEqual(imports,[CATALOG_DECODER_MODULE]);
    for(const path of paths){const code=groups.transform(sources.get(path)!,path)!.code;assert.ok(code.includes(JSON.stringify(id)),path);for(const other of Object.keys(PRESENTATION_COPY_GROUPS))if(other!==group)assert.ok(!code.includes(JSON.stringify(PRESENTATION_GROUP_PREFIX+other)),path);}
  }
});

test('group output is independent of source line endings, transform order and Windows path spelling',()=>{
  const crlf=createGroupedPresentationCopies({readSource:path=>sources.get(path)!.replace(/\r?\n/g,'\r\n')});
  const again=createGroupedPresentationCopies({readSource:path=>sources.get(path)!});
  for(const group of Object.keys(PRESENTATION_COPY_GROUPS)){const id=PRESENTATION_GROUP_PREFIX+group;assert.equal(crlf.load(id),groups.load(id));assert.equal(again.load(id),groups.load(id));}
  for(const path of [...allPaths].reverse()){
    const source=sources.get(path)!,expected=groups.transform(source,path)!.code;
    assert.equal(again.transform(source,'C:\\Users\\Test Name\\İstanbul#%\\'+path.replaceAll('/','\\')+'?build')!.code,expected);
    assert.equal(crlf.transform(source.replace(/\r?\n/g,'\r\n'),path)!.code.replaceAll('\r\n','\n'),expected.replaceAll('\r\n','\n'));
  }
});

test('grouping rejects stale or unsupported source and leaves unrelated modules untouched',()=>{
  const path=allPaths[0],source=sources.get(path)!;
  assert.throws(()=>groups.transform(source+'\n// concurrent edit',path),/changed during the build/);
  assert.equal(groups.transform(source,'packages/core/src/transportProject.ts'),null);
  assert.equal(groups.has(PRESENTATION_GROUP_PREFIX+'unknown'),false);assert.equal(groups.load(PRESENTATION_GROUP_PREFIX+'unknown'),undefined);
  assert.throws(()=>createGroupedPresentationCopies({readSource:p=>p===path?'const ignored=1;':sources.get(p)!}),/Missing grouped/);
});

test('inline packing preserves actual function calls, arguments, return values and call order',async()=>{
  const path='apps/web/src/components/PolicyComparison.tsx';
  const source='const events=[];function t(...args){events.push(args);return args.join("|");}\n'+
    'const __oeTranslationTriples=7;\nexport const values=[t("English",`Türkçe 🙂`,"Deutsch"),t("\\u0130stanbul","quoted \\\" text","% # \\n end"),(()=>{function t(...args){return args.reverse()}return t("inner","iç","innen")})()];export {events};';
  const packed=compileInlineTranslations(source,path);assert.ok(packed);
  assert.ok(packed.code.includes('const __oeTranslationTriples_='));
  assert.ok(packed.code.includes('function t(...args){events.push(args);return args.join("|");}'));
  const original=await evaluate(source,path),actual=await evaluate(packed.code,path);
  assert.deepEqual(actual.values,original.values);assert.deepEqual(actual.events,original.events);
});

test('inline packing accepts only the fixed files and fully literal three-argument calls',()=>{
  const path='apps/web/src/components/PolicyComparison.tsx';
  for(const source of ['t("x",value,"z");','t("x",call(),"z");','t("x",`dynamic ${value}`,"z");','object.t("x","y","z");','new t("x","y","z");','t("x","y");','t("x","y","z",1);'])assert.equal(compileInlineTranslations(source,path),null,source);
  const source='t("x","y","z");\n';assert.equal(compileInlineTranslations(source,'apps/web/src/components/Unknown.tsx'),null);
  assert.throws(()=>compileInlineTranslations('const broken=;',path),/Invalid authored/);
  const result=compileInlineTranslations(source,path)!.code;
  assert.equal(compileInlineTranslations(source,'C:\\root\\'+path.replaceAll('/','\\')+'?build')!.code,result);
  assert.equal(compileInlineTranslations(source.replaceAll('\n','\r\n'),path)!.code.replaceAll('\r\n','\n'),result);
});

test('extra TSX copy packing changes only the explicit data declaration, preserving JSX and unsupported expressions',()=>{
  const path='apps/web/src/components/WorkspaceLauncher.tsx',long=JSON.stringify('Türkçe, English and Deutsch '.repeat(30));
  const source='const copy={title:'+long+',count:call()};export const View=()=> <button>{copy.title}</button>;';
  assert.equal(compilePresentationCopies(source,path),null,'Original ten-module allowlist stays narrow');
  const packed=compilePresentationCopies(source,path,PRESENTATION_EXTRA_COPY_TABLES);assert.ok(packed);
  assert.ok(packed.code.includes('count:call()'));assert.ok(packed.code.includes('export const View=()=> <button>{copy.title}</button>;'));
});

test('sharing fixed copy payloads reduces emitted bytes without dropping any group member',()=>{
  let independent=0,grouped=0;
  for(const path of allPaths){const source=sources.get(path)!,compiled=compilePresentationCopies(source,path,allowlist)??compileInlineTranslations(source,path)??compilePresentationProse(source,path);assert.ok(compiled,path);independent+=Buffer.byteLength(compiled.code);grouped+=Buffer.byteLength(groups.transform(source,path)!.code);}
  for(const group of Object.keys(PRESENTATION_COPY_GROUPS))grouped+=Buffer.byteLength(groups.load(PRESENTATION_GROUP_PREFIX+group)!);
  assert.ok(grouped+5000<independent,'Shared history yields substantial emitted-byte headroom');
});

test('project copy group saves emitted data bytes without moving either table into startup',()=>{
  const emitted=(code:string,path:string)=>{let bytes=0;const result=compilePresentationAssets(code,path,(payload:Uint8Array)=>{bytes+=payload.length;return 'fixture'});assert.ok(result&&bytes>0,path);return bytes;};
  const paths=PRESENTATION_COPY_GROUPS.project;
  const separate=paths.reduce((sum,path)=>sum+emitted(compilePresentationCopies(sources.get(path)!,path)!.code,path),0);
  const id=PRESENTATION_GROUP_PREFIX+'project',combined=emitted(groups.load(id)!,id);
  assert.ok(combined+350<=separate,`Grouped ${combined}, separate ${separate}`);
  for(const path of paths)assert.ok(groups.transform(sources.get(path)!,path)!.code.includes(JSON.stringify(id)));
 });
