import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from '../../../apps/web/node_modules/typescript/lib/typescript.js';
import {DISPLAY_LABELS} from '../src/presentationLabels.ts';
import {CATALOG_DECODER_MODULE,catalogDecoderModule} from '../../../apps/web/build/presentationCatalogCodec.mjs';
import {PRESENTATION_KEYS_MODULE} from '../../../apps/web/build/presentationLabelTransform.mjs';
import {PRESENTATION_LITERAL_SOURCES,PRESENTATION_PROSE_SOURCES,compilePresentationLabelValues,compilePresentationProse} from '../../../apps/web/build/presentationLiteralTransform.mjs';
import {compilePresentationCopies} from '../../../apps/web/build/presentationCopyTransform.mjs';
import {PRESENTATION_GROUP_PREFIX,PRESENTATION_COPY_GROUPS,PRESENTATION_EXTRA_COPY_TABLES,createGroupedPresentationCopies} from '../../../apps/web/build/groupedPresentationCopyTransform.mjs';

const root=new URL('../../../',import.meta.url),pathFor=(name:string)=>fileURLToPath(new URL(name,root));
const read=(name:string)=>readFileSync(pathFor(name),'utf8');
const dataUrl=(source:string)=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const decoderUrl=dataUrl(catalogDecoderModule());
const keysUrl=dataUrl('export const presentationKeys=Object.freeze('+JSON.stringify(Object.keys(DISPLAY_LABELS))+');');
function moduleUrl(source:string,path:string,overrides:Record<string,string>={}){
  let code=ts.transpileModule(source,{fileName:path,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const file=ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),edits:{start:number;end:number;text:string}[]=[];
  for(const statement of file.statements)if(ts.isImportDeclaration(statement)&&ts.isStringLiteral(statement.moduleSpecifier)){
    const name=statement.moduleSpecifier.text,url=overrides[name]??(name===CATALOG_DECODER_MODULE?decoderUrl:name===PRESENTATION_KEYS_MODULE?keysUrl:name.startsWith('.')?new URL(name,pathToFileURL(path)).href:undefined);
    assert.ok(url,'Only real relative or explicit generated dependencies: '+name);
    edits.push({start:statement.moduleSpecifier.getStart(file),end:statement.moduleSpecifier.end,text:JSON.stringify(url)});
  }
  for(const edit of edits.reverse())code=code.slice(0,edit.start)+edit.text+code.slice(edit.end);
  return dataUrl(code);
}
const evaluate=(source:string,path:string,overrides?:Record<string,string>)=>import(moduleUrl(source,path,overrides));
const groups=createGroupedPresentationCopies();
const overrides=Object.fromEntries(Object.keys(PRESENTATION_COPY_GROUPS).map(group=>{const id=PRESENTATION_GROUP_PREFIX+group;return [id,moduleUrl(groups.load(id)!,pathFor('group.ts'))];}));

test('catalog-key literals retain exact values, evaluation order, property keys and mutable container isolation',async()=>{
  const path=pathFor('apps/web/src/components/FleetManager.tsx'),label='Daily service load (t/day)';
  assert.ok(Object.hasOwn(DISPLAY_LABELS,label));
  const source='"use strict";const __oePresentationValues=1;type Label="'+label+'";\n'+
    'const events=[];function value(v){events.push(v);return v;}\n'+
    'export const values=[value("'+label+'"),{label:"Transfer Station","'+label+'":"unchanged property key"},true?"Transfer Station":"Unknown exact text",("'+label+'" as Label),"Transfer Station"==="Transfer Station"];\n'+
    'export function again(){return ["'+label+'"];};export {events};';
  const packed=compilePresentationLabelValues(source,path);assert.ok(packed);
  assert.ok(packed.code.includes('as __oePresentationValues_'));
  assert.ok(packed.code.includes('"use strict";'));
  assert.ok(packed.code.includes('type Label="'+label+'"'));
  assert.ok(packed.code.includes('"'+label+'":"unchanged property key"'));
  const original=await evaluate(source,path),actual=await evaluate(packed.code,path);
  assert.deepEqual(actual.values,original.values);assert.deepEqual(actual.events,original.events);
  const first=actual.again();first[0]='edited by caller';assert.deepEqual(actual.again(),original.again());
});

test('literal pooling excludes unknown modules, syntax-only strings, JSX attributes, templates and dynamic imports',()=>{
  const path='apps/web/src/components/FleetManager.tsx';
  const source='type Label="Transfer Station";const object={"Transfer Station":1};const view=<p title="Transfer Station">Transfer Station</p>;const template=`Transfer Station`;const tagged=String.raw`Transfer Station`;const later=()=>import("Transfer Station");';
  assert.equal(compilePresentationLabelValues(source,path),null);
  assert.equal(compilePresentationLabelValues('const label="Transfer Station";','apps/web/src/components/Unknown.tsx'),null);
  assert.equal(compilePresentationLabelValues('const label="Transfer Station";','apps/web/src/components/NotFleetManager.tsx'),null);
  assert.equal(compilePresentationLabelValues('const label="User-authored unknown label";',path),null);
  assert.throws(()=>compilePresentationLabelValues('const invalid = ;',path),/Invalid authored/);
  assert.deepEqual(PRESENTATION_PROSE_SOURCES,['packages/core/src/academyCatalog.ts','packages/core/src/challengeFeedback.ts']);
});

test('every literal-pool source is deterministic across Windows paths, query suffixes and LF/CRLF formatting',()=>{
  for(const path of [...PRESENTATION_LITERAL_SOURCES,...PRESENTATION_PROSE_SOURCES]){
    const source=read(path),compile=PRESENTATION_PROSE_SOURCES.includes(path)?compilePresentationProse:compilePresentationLabelValues;
    const expected=compile(source,path);assert.ok(expected,path);
    assert.equal(compile(source,'C:\\Test Name\\İstanbul#%\\'+path.replaceAll('/','\\')+'?build')!.code,expected.code,path);
    assert.equal(compile(source.replace(/\r?\n/g,'\r\n'),path)!.code.replaceAll('\r\n','\n'),expected.code.replaceAll('\r\n','\n'),path);
  }
});

test('packed engineering Map retains every key, language, wrapper, whitespace and unknown-message behavior',async()=>{
  const relative='packages/core/src/engineeringLocalization.ts',path=pathFor(relative),source=read(relative),packed=groups.transform(source,path);assert.ok(packed);
  const original=await evaluate(source,path),actual=await evaluate(packed.code,path,overrides);
  assert.deepEqual(Object.keys(actual),Object.keys(original));assert.deepEqual(actual.engineeringMessageKeys(),original.engineeringMessageKeys());
  for(const message of [...original.engineeringMessageKeys(),'Unknown user-supplied text',''])for(const language of ['en','tr','de','unknown',null])for(const prefix of ['','Baseline: ','Alternative: Gas results unavailable: ']){
    const text=' \t'+prefix+message+'\n ';
    assert.equal(actual.localizeEngineeringMessage(language,text),original.localizeEngineeringMessage(language,text),String(language)+' '+message);
  }
  const changed=actual.engineeringMessageKeys();changed[0]='changed';assert.deepEqual(actual.engineeringMessageKeys(),original.engineeringMessageKeys());
});

test('Map packing retains constructor calls and rejects nonliteral entries or other declarations',async()=>{
  const path=pathFor('packages/core/src/engineeringLocalization.ts'),value='English Türkçe Deutsch 😀 '.repeat(20);
  const source='const events=[];class Map {constructor(entries){events.push(entries);}}const messages=new Map([['+JSON.stringify(value)+',["one","two"]]]);export {events};';
  const packed=compilePresentationCopies(source,path,PRESENTATION_EXTRA_COPY_TABLES);assert.ok(packed);
  assert.ok(packed.code.includes('const messages=new Map('));
  const original=await evaluate(source,path),actual=await evaluate(packed.code,path);assert.deepEqual(actual.events,original.events);
  for(const source of ['const messages=new Map([[call(),"text"]]);','const messages=new Map([["key",1]]);','const messages=Map([["key","text"]]);','const different=new Map([['+JSON.stringify(value)+',"text"]]);'])assert.equal(compilePresentationCopies(source,path,PRESENTATION_EXTRA_COPY_TABLES),null,source);
});

test('Academy prose packing preserves all mission definitions, numerical results, feedback and independent returned objects',async()=>{
  const relative='packages/core/src/academyCatalog.ts',path=pathFor(relative),source=read(relative),packed=groups.transform(source,path);assert.ok(packed);
  const original=await evaluate(source,path),actual=await evaluate(packed.code,path,overrides);
  assert.deepEqual(Object.keys(actual),Object.keys(original));assert.deepEqual(actual.listAcademyMissions(),original.listAcademyMissions());
  for(const mission of original.listAcademyMissions()){
    assert.deepEqual(actual.createAcademyDraft(mission.id),original.createAcademyDraft(mission.id));
    for(const decisions of [original.createAcademyDraft(mission.id),mission.example]){
      assert.deepEqual(actual.validateAcademyDecisions(mission.id,decisions),original.validateAcademyDecisions(mission.id,decisions));
      assert.deepEqual(actual.evaluateAcademyMission(mission.id,decisions),original.evaluateAcademyMission(mission.id,decisions));
      for(const level of [0,1,2])assert.deepEqual(actual.getAcademyFeedback(mission.id,decisions,level),original.getAcademyFeedback(mission.id,decisions,level));
    }
    const changed=actual.getAcademyMission(mission.id);changed.title='edited';changed.assumptions[0]='edited';changed.decisions[0].label='edited';assert.deepEqual(actual.getAcademyMission(mission.id),original.getAcademyMission(mission.id));
  }
  const error=(run:()=>unknown)=>{try{run();return null}catch(e){assert.ok(e instanceof Error);return [e.constructor.name,e.message]}};
  for(const id of ['unknown',''])assert.deepEqual(error(()=>actual.getAcademyMission(id)),error(()=>original.getAcademyMission(id)));
});

test('packed challenge prose preserves concept/direction/worked-example branches and exact errors',async()=>{
  const relative='packages/core/src/challengeFeedback.ts',path=pathFor(relative),source=read(relative),packed=groups.transform(source,path);assert.ok(packed);
  const original=await evaluate(source,path),actual=await evaluate(packed.code,path,overrides);
  for(const decisions of [{recyclingPercent:30,compostingPercent:50},{recyclingPercent:55,compostingPercent:65}])for(const level of [0,1,2,3])assert.deepEqual(actual.getChallengeFeedback('save-the-city',decisions,level),original.getChallengeFeedback('save-the-city',decisions,level));
  const error=(run:()=>unknown)=>{try{run();return null}catch(e){assert.ok(e instanceof Error);return [e.constructor.name,e.message]}};
  for(const level of [-1,4,'1',null])assert.deepEqual(error(()=>actual.getChallengeFeedback('save-the-city',{},level)),error(()=>original.getChallengeFeedback('save-the-city',{},level)));
});

test('prose pooling retains Unicode, escapes, repeated literals, nested calls and original tagged-template text',async()=>{
  const path=pathFor('packages/core/src/challengeFeedback.ts'),message='Escaped quote " slash \\ newline\n Türkçe 😀 \u0000';
  const source='const __oePresentationProse=1;const events=[];function note(text){events.push(text);return text;}export const values=[note('+JSON.stringify(message)+'),note('+JSON.stringify(message)+'),(()=>{return '+JSON.stringify(message)+'})(),String.raw`Keep this tagged template literal exactly`];export {events};';
  const packed=compilePresentationProse(source,path);assert.ok(packed);
  assert.ok(packed.code.includes('const __oePresentationProse_='));
  assert.ok(packed.code.includes('String.raw`Keep this tagged template literal exactly`'));
  const original=await evaluate(source,path),actual=await evaluate(packed.code,path);assert.deepEqual(actual.values,original.values);assert.deepEqual(actual.events,original.events);
});

test('eager and lazy material translations retain public exports and all language values',async()=>{
  for(const relative of ['apps/web/src/materialsLabCopy.ts','apps/web/src/materialsWorkspaceCopy.ts']){
    const path=pathFor(relative),source=read(relative),packed=groups.transform(source,path);assert.ok(packed);
    const original=await evaluate(source,path),actual=await evaluate(packed.code,path,overrides);assert.deepEqual(Object.keys(actual),Object.keys(original));
    for(const language of ['en','tr','de'])for(const name of ['materialsLabCopy','materialsCopy'])if(original[name])assert.deepEqual(actual[name](language),original[name](language));
    if(original.materialsOwnLabel)for(const language of ['en','tr','de'])for(const key of ['physical','elemental','biodegradability','scope','share','C','N','municipal.generated','fleet.transferLoad','unknown'])assert.equal(actual.materialsOwnLabel(language,key),original.materialsOwnLabel(language,key));
  }
});
