import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {registerHooks} from 'node:module';
import ts from '../../../apps/web/node_modules/typescript/lib/typescript.js';
import {DISPLAY_LABELS} from '../src/presentationLabels.ts';
import {CATALOG_DECODER_MODULE,catalogDecoderModule} from '../../../apps/web/build/presentationCatalogCodec.mjs';
import {PRESENTATION_COPY_TABLES,compilePresentationCopies} from '../../../apps/web/build/presentationCopyTransform.mjs';
import {PRESENTATION_KEYS_MODULE,PRESENTATION_LABEL_COMPONENTS,compilePresentationLabelCalls,presentationKeysModule} from '../../../apps/web/build/presentationLabelTransform.mjs';

const root=new URL('../../../',import.meta.url);
const dataUrl=(code:string)=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const decoderUrl=dataUrl(catalogDecoderModule());
// A generated absolute import is a filesystem path, not a bare ESM package.
// Explicit path styles make the Windows regression runnable on every test host.
const windowsAbsolute=(path:string)=>/^[a-z]:[\\/]/i.test(path)||path.startsWith('\\\\')||path.startsWith('//');
const fileUrl=(path:string)=>pathToFileURL(path,{windows:windowsAbsolute(path)}).href;
const importUrl=(name:string,path:string)=>name.startsWith('.')?new URL(name,fileUrl(path)).href:windowsAbsolute(name)||name.startsWith('/')?fileUrl(name):undefined;
// Execute transpiled modules with only their real relative dependencies and the emitted decoder.
// The production transforms themselves never evaluate authored source.
const moduleUrl=(source:string,path:string,overrides:Record<string,string>={})=>{
  let code=ts.transpileModule(source,{fileName:path,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const file=ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  const edits:{start:number;end:number;text:string}[]=[];
  for(const statement of file.statements){
    if(!ts.isImportDeclaration(statement)||!ts.isStringLiteral(statement.moduleSpecifier))continue;
    const name=statement.moduleSpecifier.text;
    const url=overrides[name]??(name===CATALOG_DECODER_MODULE?decoderUrl:importUrl(name,path));
    assert.ok(url,'Explicit import resolution: '+name);
    edits.push({start:statement.moduleSpecifier.getStart(file),end:statement.moduleSpecifier.end,text:JSON.stringify(url)});
  }
  for(const edit of edits.reverse())code=code.slice(0,edit.start)+edit.text+code.slice(edit.end);
  return dataUrl(code);
};
const evaluate=(source:string,path:string,overrides?:Record<string,string>)=>import(moduleUrl(source,path,overrides));
const pathFor=(name:string)=>fileURLToPath(new URL(name,root));
const copyPath=pathFor('apps/web/src/projectEntryCopy.ts');
const componentPath=pathFor('apps/web/src/components/GasLab.tsx');
const languages=['en','tr','de'] as const;

test('test imports resolve Windows drive paths with separators, Unicode and URL metacharacters on every host',()=>{
  const expected='file:///C:/Users/Test%20Name/%C4%B0stanbul%23%25/presentationLabels.ts';
  for(const path of ['C:/Users/Test Name/İstanbul#%/presentationLabels.ts','C:\\Users\\Test Name\\İstanbul#%\\presentationLabels.ts'])assert.equal(importUrl(path,componentPath),expected);
  assert.equal(importUrl('../src/presentationLabels.ts','C:/repo/tests/case.ts'),'file:///C:/repo/src/presentationLabels.ts');
});
test('test imports resolve UNC and POSIX paths without borrowing the execution hosts path semantics',()=>{
  for(const path of ['//server/share/Test Name/presentationLabels.ts','\\\\server\\share\\Test Name\\presentationLabels.ts'])assert.equal(importUrl(path,componentPath),'file://server/share/Test%20Name/presentationLabels.ts');
  assert.equal(importUrl('/repo/Test Name/İstanbul#%/labels.ts',componentPath),'file:///repo/Test%20Name/%C4%B0stanbul%23%25/labels.ts');
  assert.equal(importUrl('../src/labels.ts','/repo/tests/case.ts'),'file:///repo/src/labels.ts');
  assert.equal(importUrl('../src/labels.ts','\\\\server\\share\\tests\\case.ts'),'file://server/share/src/labels.ts');
});
test('test import resolution keeps bare packages, virtual names and drive-relative paths explicit',()=>{
  for(const name of ['react','C:relative.ts','virtual:unmapped','https://example.org/code.js','data:text/javascript,export default 1'])assert.equal(importUrl(name,componentPath),undefined,name);
  assert.throws(()=>moduleUrl('import "C:relative.ts";',componentPath),/Explicit import resolution/);
});
test('actual 907-key virtual modules load through Windows drive, UNC and POSIX aliases with identical immutable results',async()=>{
  const catalog=new URL('../src/presentationLabels.ts',import.meta.url).href;
  const aliases=['C:/Users/Test Name/İstanbul#%/presentationLabels.ts','\\\\server\\share\\Test Name\\presentationLabels.ts','/portable/Test Name/İstanbul#%/presentationLabels.ts'];
  const urls=new Set(aliases.map(fileUrl));
  const hooks=registerHooks({resolve(specifier,context,nextResolve){return nextResolve(urls.has(specifier)?catalog:specifier,context);}});
  try{
    for(const path of aliases){
      const source=presentationKeysModule().replace(/from ("(?:[^"\\]|\\.)*")/,()=>`from ${JSON.stringify(path)}`);
      const loaded=await import(moduleUrl(source,componentPath));
      assert.deepEqual(Object.keys(loaded),['presentationKeys']);assert.deepEqual(loaded.presentationKeys,Object.keys(DISPLAY_LABELS));assert.equal(loaded.presentationKeys.length,907);assert.ok(Object.isFrozen(loaded.presentationKeys));
    }
  }finally{hooks.deregister();}
});

test('every allowlisted authored copy table retains all nested strings, array order and key order',async()=>{
  for(const [relative,names] of Object.entries(PRESENTATION_COPY_TABLES)){
    const path=pathFor(relative),source=readFileSync(path,'utf8');
    const transformed=compilePresentationCopies(source,path);
    assert.ok(transformed,relative+' has useful literal tables');
    const expose='\nexport const __copyTables={'+names.join(',')+'};';
    const original=await evaluate(source+expose,path),packed=await evaluate(transformed.code+expose,path);
    assert.deepEqual(Object.keys(packed),Object.keys(original),relative+' runtime exports');
    assert.deepEqual(packed.__copyTables,original.__copyTables,relative+' table values');
    assert.equal(JSON.stringify(packed.__copyTables),JSON.stringify(original.__copyTables),relative+' insertion order');
    for(const name of Object.keys(original)){
      if(typeof original[name]==='function')assert.equal(String(packed[name]),String(original[name]),relative+' function '+name);
      else assert.deepEqual(packed[name],original[name],relative+' export '+name);
    }
    for(const language of languages){
      for(const name of ['engineeringCopy','operationsCopy','guidedCopy','cityFormCopy','projectEntryCopy','projectWorkspaceCopy','academyText','studioText']){
        if(typeof original[name]==='function')assert.deepEqual(packed[name](language),original[name](language),relative+' '+name+' '+language);
      }
      if(original.engineeringLabel)for(const key of [...Object.keys(original.__copyTables.labels),'untranslated user text'])assert.equal(packed.engineeringLabel(language,key),original.engineeringLabel(language,key));
      if(original.operationsLabel)for(const key of [...Object.keys(original.__copyTables.labels),'0','001','125'])assert.equal(packed.operationsLabel(language,key),original.operationsLabel(language,key));
      if(original.guidedUnitLabel&&original.__copyTables.units)for(const key of [...Object.keys(original.__copyTables.units[language]),'unknown-unit'])assert.equal(packed.guidedUnitLabel(language,key),original.guidedUnitLabel(language,key));
      if(original.workspaceLinks)for(const connected of [false,true])for(const query of ['','gas','çöp'])assert.deepEqual(packed.workspaceLinks(language,connected,query),original.workspaceLinks(language,connected,query));
    }
  }
});

test('partial copy packing preserves calls, spread/getter order, duplicate keys and numeric expressions',async()=>{
  const long=JSON.stringify('İstanbul München 雪🙂 '.repeat(30));
  const source=`const events=[];
    function spread(){events.push('spread');return {get fromSpread(){events.push('getter');return 'retained';}};}
    const copy={first:${long},...spread(),count: 2,calculated: (events.push('calculation'), 3 * 7),duplicate:${long},duplicate:'last',tail:${long},get observed(){events.push('observed');return 'getter-value';}};
    export {copy,events};`;
  const transformed=compilePresentationCopies(source,copyPath);
  assert.ok(transformed);
  for(const preserved of ['...spread()','count: 2',"calculated: (events.push('calculation'), 3 * 7)","get observed(){events.push('observed');return 'getter-value';}"])assert.ok(transformed.code.includes(preserved));
  const original=await evaluate(source,copyPath),packed=await evaluate(transformed.code,copyPath);
  assert.deepEqual(packed.events,['spread','getter','calculation']);
  assert.equal(JSON.stringify(packed.copy),JSON.stringify(original.copy));
  assert.deepEqual(packed.events,original.events);
  assert.equal(packed.copy.duplicate,'last');
  assert.equal(Object.getOwnPropertyDescriptor(packed.copy,'observed')?.get?.toString(),Object.getOwnPropertyDescriptor(original.copy,'observed')?.get?.toString());
});

test('copy transform never evaluates unsupported expressions or changes object prototypes',async()=>{
  const long=JSON.stringify('prototype and unknown expression guard '.repeat(20));
  for(const initializer of ['{value:42}','{value:true}','{value:null}','{value:unknown}', '{value:call()}', '{value:["x",42]}','{value:[,]}','{value:[...other]}','{[call()]:"value"}','{get value(){return call();}}','{method(){return call();}}'])assert.equal(compilePresentationCopies('const copy='+initializer+';',copyPath),null);
  const unknown=`const copy={...neverCallThisAtBuild(),safe:${long},[neverCallThisEither()]:${long}};`;
  const untouched=compilePresentationCopies(unknown,copyPath);
  assert.ok(untouched?.code.includes('...neverCallThisAtBuild()'));
  assert.ok(untouched.code.includes('[neverCallThisEither()]'));
  const source=`const copy={__proto__:{marker:'prototype'},constructor:${long},safe:${long}};export {copy};`;
  const transformed=compilePresentationCopies(source,copyPath);
  assert.ok(transformed?.code.includes("__proto__:{marker:'prototype'}"));
  const original=await evaluate(source,copyPath),packed=await evaluate(transformed.code,copyPath);
  assert.deepEqual(Object.getPrototypeOf(packed.copy),Object.getPrototypeOf(original.copy));
  assert.equal(JSON.stringify(packed.copy),JSON.stringify(original.copy));
});

test('copy allowlist, top-level const restriction and collision-safe deterministic emission are explicit',async()=>{
  const table=JSON.stringify({title:'unchanged literal text '.repeat(30),array:['one','two','three']});
  for(const source of ['const unrelated='+table+';','let copy='+table+';','function outer(){const copy='+table+';}'])assert.equal(compilePresentationCopies(source,copyPath),null);
  const source='const __oePresentationCopies=1;\nconst copy=('+table+') as const;\nexport {copy};\n';
  assert.equal(compilePresentationCopies(source,pathFor('packages/core/src/operationsProject.ts')),null);
  const transformed=compilePresentationCopies(source,copyPath);
  assert.ok(transformed?.code.includes('const __oePresentationCopies_='));
  assert.equal(transformed.code,compilePresentationCopies(source,copyPath)?.code);
  assert.equal(transformed.code,compilePresentationCopies(source,copyPath.replaceAll('/','\\')+'?build')?.code);
  assert.equal(transformed.code,compilePresentationCopies(source.replaceAll('\n','\r\n'),copyPath)?.code.replaceAll('\r\n','\n'));
  const original=await evaluate(source,copyPath),packed=await evaluate(transformed.code,copyPath);
  assert.deepEqual(packed.copy,original.copy);
  assert.throws(()=>compilePresentationCopies('const copy={broken:;',copyPath),/Invalid authored/);
});

test('the virtual index uses all 907 immutable original keys in exact insertion order',async()=>{
  const result=await import(moduleUrl(presentationKeysModule(),componentPath));
  assert.deepEqual(Object.keys(result),['presentationKeys']);
  assert.deepEqual(result.presentationKeys,Object.keys(DISPLAY_LABELS));
  assert.equal(result.presentationKeys.length,907);
  assert.ok(Object.isFrozen(result.presentationKeys));
});

test('every transformed call in the explicit component allowlist resolves to its original English literal',()=>{
  const keys=Object.keys(DISPLAY_LABELS);let total=0;
  for(const name of PRESENTATION_LABEL_COMPONENTS){
    const path=pathFor('apps/web/src/components/'+name+'.tsx'),source=readFileSync(path,'utf8');
    const original=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),expected:string[]=[];
    const visitOriginal=(node:ts.Node)=>{if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='oeText'&&node.arguments.length===1&&ts.isStringLiteral(node.arguments[0])&&Object.hasOwn(DISPLAY_LABELS,node.arguments[0].text))expected.push(node.arguments[0].text);ts.forEachChild(node,visitOriginal);};visitOriginal(original);
    const transformed=compilePresentationLabelCalls(source,path);assert.ok(transformed,name);
    const packed=ts.createSourceFile(path,transformed.code,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),actual:string[]=[];
    const visitPacked=(node:ts.Node)=>{if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='oeText'&&node.arguments.length===1&&ts.isElementAccessExpression(node.arguments[0])){const argument=node.arguments[0];if(ts.isIdentifier(argument.expression)&&argument.expression.text.startsWith('__oePresentationKeys')&&ts.isNumericLiteral(argument.argumentExpression))actual.push(keys[Number(argument.argumentExpression.text)]);}ts.forEachChild(node,visitPacked);};visitPacked(packed);
    assert.deepEqual(actual,expected,name);total+=actual.length;
  }
  assert.ok(total>500,'All existing component call sites are exercised');
});

test('indexed calls reproduce actual EN/TR/DE lookup results for every authored catalog key',async()=>{
  const keys=Object.keys(DISPLAY_LABELS),source='import {oeText} from "../i18n/languageStore";\nexport const values=['+keys.map(key=>'oeText('+JSON.stringify(key)+')').join(',')+'];';
  const transformed=compilePresentationLabelCalls(source,componentPath);assert.ok(transformed);
  const presentationUrl=new URL('../src/presentation.ts',import.meta.url).href;
  const lookup=dataUrl('import {displayText} from '+JSON.stringify(presentationUrl)+';export function oeText(text){return [displayText("en",text),displayText("tr",text),displayText("de",text)];}');
  const overrides={'../i18n/languageStore':lookup,[PRESENTATION_KEYS_MODULE]:moduleUrl(presentationKeysModule(),componentPath)};
  const original=await evaluate(source,componentPath,overrides),packed=await evaluate(transformed.code,componentPath,overrides);
  assert.deepEqual(packed.values,original.values);
  assert.equal(packed.values.length,907);
});

test('unknown, dynamic, untrusted, type-only, duplicate and shadowed oeText bindings remain untouched',()=>{
  const key=JSON.stringify(Object.keys(DISPLAY_LABELS)[0]),trusted='import {oeText} from "../i18n/languageStore";';
  for(const source of [
    'oeText('+key+');',
    'import {oeText} from "untrusted";oeText('+key+');',
    'import type {oeText} from "../i18n/languageStore";oeText('+key+');',
    'import {type oeText} from "../i18n/languageStore";oeText('+key+');',
    'import {something as oeText} from "../i18n/languageStore";oeText('+key+');',
    'import {oeText as other} from "../i18n/languageStore";oeText('+key+');',
    trusted+trusted+'oeText('+key+');',
    trusted+'function local(oeText){return oeText('+key+');}',
    trusted+'function local({oeText}){return oeText('+key+');}',
    trusted+'const dynamic="";oeText(dynamic);oeText("not a catalog key");oeText(`template`);oeText('+key+',1);other.oeText('+key+');',
  ])assert.equal(compilePresentationLabelCalls(source,componentPath),null,source);
  assert.equal(compilePresentationLabelCalls(trusted+'oeText('+key+');',pathFor('apps/web/src/components/Unknown.tsx')),null);
  assert.throws(()=>compilePresentationLabelCalls('const broken=;',componentPath),/Invalid authored/);
});

test('known calls retain the original function and use deterministic collision-safe index imports',()=>{
  const key=JSON.stringify(Object.keys(DISPLAY_LABELS)[0]),source='import {oeText} from "../i18n/languageStore.ts";\nconst __oePresentationKeys=1;\nexport const value=oeText('+key+');\n';
  const transformed=compilePresentationLabelCalls(source,componentPath);assert.ok(transformed);
  assert.ok(transformed.code.includes('presentationKeys as __oePresentationKeys_'));
  assert.ok(transformed.code.includes('oeText(__oePresentationKeys_[0])'));
  assert.ok(transformed.code.includes('import {oeText} from "../i18n/languageStore.ts";'));
  assert.equal(transformed.code,compilePresentationLabelCalls(source,componentPath)?.code);
  assert.equal(transformed.code,compilePresentationLabelCalls(source,componentPath.replaceAll('/','\\')+'?build')?.code);
  assert.equal(transformed.code,compilePresentationLabelCalls(source.replaceAll('\n','\r\n'),componentPath)?.code.replaceAll('\r\n','\n'));
});
