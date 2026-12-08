import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DISPLAY_LABELS} from '../src/presentationLabels.ts';
import {EN_MESSAGES,TR_MESSAGES,DE_MESSAGES} from '../src/i18nMessages.ts';
import {catalogDecoderModule,compileFoundationCatalogs,compilePresentationCatalog,decodeCatalogPayload,encodeCatalogPayload} from '../../../apps/web/build/presentationCatalogCodec.mjs';
import {compactPresentationCatalog} from '../../../apps/web/build/compactPresentationCatalog.ts';

const source=(name:string)=>readFileSync(new URL(`../src/${name}.ts`,import.meta.url),'utf8');
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const moduleFrom=(code:string)=>import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
// Independent transport writer for hand-authored byte streams; it has no compression logic.
const transport=(bytes:number[])=>{
  const alphabet='!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxy';
  const word=(value:bigint)=>[4,3,2,1,0].map(power=>alphabet[Number(value/85n**BigInt(power)%85n)]).join('');
  const words=[word(BigInt(bytes.length))];
  for(let at=0;at<bytes.length;at+=4)words.push(word([0,1,2,3].reduce((sum,offset)=>sum+BigInt(bytes[at+offset]??0)*256n**BigInt(3-offset),0n)));
  return words.join('');
};
const frame=(size:number,payload:number[])=>transport([size>>>24,size>>>16&255,size>>>8&255,size&255,...payload]);

test('PR06 baseline preserves all 907 authored label pairs and insertion order',()=>{
  assert.equal(Object.keys(DISPLAY_LABELS).length,907);
  assert.equal(digest(DISPLAY_LABELS),'a2669895366cf654292fbee5243a469281cfc8f6848649e4f9e121757f084365');
});
test('PR06 baseline preserves every foundation language catalog exactly',()=>{
  for(const [catalog,hash] of [[EN_MESSAGES,'e10c16f9b39672342d6e36692ab28abe898d1c6162160785f2e8f5fe05a04f96'],[TR_MESSAGES,'4f3934a298db379691f611880714d3cb44360d006e42e3449c83e1345a4ce344'],[DE_MESSAGES,'709b28eeb15017a6d59ca8df769d88226ff7d57ae11f2cd37478712d1bc0f589']] as const){assert.equal(Object.keys(catalog).length,67);assert.equal(digest(catalog),hash);}
});
test('emitted production label module reproduces every authored key and translation',async()=>{
  const result=await moduleFrom(compilePresentationCatalog(source('presentationLabels')));
  assert.deepEqual(Object.keys(result),['DISPLAY_LABELS']);
  assert.deepEqual(result.DISPLAY_LABELS,DISPLAY_LABELS);
  assert.deepEqual(Object.keys(result.DISPLAY_LABELS),Object.keys(DISPLAY_LABELS));
  assert.ok(Object.isFrozen(result.DISPLAY_LABELS));
  assert.equal(Object.getPrototypeOf(result.DISPLAY_LABELS),Object.prototype);
});
test('emitted foundation module preserves all three runtime exports and frozen records',async()=>{
  const result=await moduleFrom(compileFoundationCatalogs(source('i18nMessages')));
  assert.deepEqual(Object.keys(result),['DE_MESSAGES','EN_MESSAGES','TR_MESSAGES']);
  for(const [name,catalog] of Object.entries({EN_MESSAGES,TR_MESSAGES,DE_MESSAGES})){assert.deepEqual(result[name],catalog);assert.deepEqual(Object.keys(result[name]),Object.keys(catalog));assert.ok(Object.isFrozen(result[name]));}
});
test('shared emitted decoder reproduces the same catalog with no ambient application state',async()=>{
  const result=await moduleFrom(catalogDecoderModule());
  const raw=JSON.stringify(DISPLAY_LABELS);
  assert.equal(result.decodeCatalogPayload(encodeCatalogPayload(raw)),raw);
});
test('encoding and module emission are deterministic under LF and CRLF source formatting',()=>{
  for(const name of ['presentationLabels','i18nMessages']){
    const compile=name==='presentationLabels'?compilePresentationCatalog:compileFoundationCatalogs;
    const text=source(name);assert.equal(compile(text),compile(text));assert.equal(compile(text),compile(text.replaceAll('\n','\r\n')));
  }
});
test('hand-authored literal and overlapping short/long copy streams decode exactly',()=>{
  assert.equal(decodeCatalogPayload(frame(3,[2,97,98,99])),'abc');
  assert.equal(decodeCatalogPayload(frame(6,[0,97,130,0])),'aaaaaa');
  assert.equal(decodeCatalogPayload(frame(8,[1,97,98,195,0,2])),'abababab');
  assert.equal(decodeCatalogPayload(frame(0,[])),'');
});
test('Unicode, JSON escaping, BOM and packet/window boundaries survive byte-exactly',()=>{
  const cases=['','a','ab','abc','a'.repeat(262144),'abc😀'.repeat(12000),'\ufeff{}','\u0000\n\r\t\\"雪İıß🙂','x'.repeat(65535)+'window'+'x'.repeat(80)+'window'];
  for(const value of cases)assert.equal(decodeCatalogPayload(encodeCatalogPayload(value)),value);
});
test('deterministic varied Unicode strings exercise literal and back-reference transitions',()=>{
  let state=63719;const symbols=Array.from('abc abc xyz0123456789İßç雪🙂\\"\n');
  for(let sample=0;sample<120;sample++){
    let text='';for(let index=0;index<sample*11;index++){state=(Math.imul(state,1664525)+1013904223)>>>0;text+=symbols[state%symbols.length];}
    assert.equal(decodeCatalogPayload(encodeCatalogPayload(text)),text);
  }
});
test('transport rejects malformed length, alphabet, word overflow and nonzero padding',()=>{
  for(const value of ['', '!', '!!!!"', 'yyyyy', '!'.repeat(333005),transport([]),transport([0,0,0])])assert.throws(()=>decodeCatalogPayload(value));
  const padded=frame(0,[0]);assert.throws(()=>decodeCatalogPayload(padded.slice(0,-1)+'#'),/padding/);
});
test('declared expansion and allocation limits are checked before output allocation',()=>{
  assert.throws(()=>decodeCatalogPayload(frame(262145,[])),/byte limit/);
  assert.throws(()=>decodeCatalogPayload(frame(0,[0,97])),/literal/);
  assert.throws(()=>decodeCatalogPayload(frame(1,[0,97,128,0])),/match/);
});
test('truncated literals, copy tokens, impossible distances and incomplete output fail',()=>{
  for(const value of [frame(3,[2,97]),frame(3,[128]),frame(3,[192,0]),frame(3,[128,0]),frame(4,[0,97,192,0,0]),frame(4,[0,97,192,0,2]),frame(4,[2,97,98,99])])assert.throws(()=>decodeCatalogPayload(value));
});
test('invalid UTF-8 and encoder oversized/unpaired-surrogate input fail explicitly',()=>{
  assert.throws(()=>decodeCatalogPayload(frame(1,[0,255])));
  assert.throws(()=>encodeCatalogPayload('a'.repeat(262145)),/byte limit/);
  assert.throws(()=>encodeCatalogPayload('\ud800'),/unpaired surrogate/);
  for(const value of [null,42,{},[]])assert.throws(()=>Reflect.apply(encodeCatalogPayload,null,[value]),TypeError);
});
test('catalog compilers reject unexpected statements or entry shape without evaluating source',()=>{
  assert.throws(()=>compilePresentationCatalog(source('presentationLabels')+'\nthrow Error("not executed");'));
  assert.throws(()=>compilePresentationCatalog(source('presentationLabels').replace('"Laboratuvarı aç →"','null')));
  assert.throws(()=>compilePresentationCatalog(source('presentationLabels').replace('"Open lab →"','"__proto__"')));
  assert.throws(()=>compileFoundationCatalogs(source('i18nMessages')+'\nexport const EXTRA=42;'));
  assert.throws(()=>compileFoundationCatalogs(source('i18nMessages').replace('"app.brand": "OpenEnviro."','"app.brand": 42')));
  assert.throws(()=>compileFoundationCatalogs(source('i18nMessages').replaceAll('"app.brand"','"__proto__"')));
});
test('compact source remains materially smaller than the original catalogs',()=>{
  const original=JSON.stringify(DISPLAY_LABELS)+JSON.stringify([EN_MESSAGES,TR_MESSAGES,DE_MESSAGES]);
  const emitted=compilePresentationCatalog(source('presentationLabels'),true)+compileFoundationCatalogs(source('i18nMessages'),true)+catalogDecoderModule();
  assert.ok(Buffer.byteLength(original)-Buffer.byteLength(emitted)>45000);
});
test('production plugin targets only the two catalogs and shares a single decoder',()=>{
  const plugin=compactPresentationCatalog();assert.equal(plugin.apply,'build');assert.equal(plugin.enforce,'pre');
  const transform=plugin.transform,resolve=plugin.resolveId,load=plugin.load;
  if(typeof transform!=='function'||typeof resolve!=='function'||typeof load!=='function')throw new Error('Missing catalog hooks');
  assert.equal(Reflect.apply(transform,{},['unchanged','/repo/packages/core/src/cityScenario.ts']),null);
  for(const [file,path] of [['presentationLabels','C:\\repo\\packages\\core\\src\\presentationLabels.ts'],['i18nMessages','/repo/packages/core/src/i18nMessages.ts?build']]){
    const output=Reflect.apply(transform,{},[source(file),path]);assert.ok(output.code.includes('virtual:openenviro-presentation-catalog-decoder'));
  }
  assert.equal(Reflect.apply(resolve,{},['other']),null);
  const id=Reflect.apply(resolve,{},['virtual:openenviro-presentation-catalog-decoder']);
  assert.equal(Reflect.apply(load,{},[id]),catalogDecoderModule());
  assert.equal(Reflect.apply(load,{},['other']),null);
});
