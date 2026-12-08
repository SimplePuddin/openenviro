import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {constants,deflateRawSync,inflateRawSync} from 'node:zlib';
import {DISPLAY_LABELS} from '../src/presentationLabels.ts';
import {EN_MESSAGES,TR_MESSAGES,DE_MESSAGES} from '../src/i18nMessages.ts';
import {catalogDecoderModule,compileFoundationCatalogs,compilePresentationCatalog,decodeCatalogPayload,encodeCatalogPayload} from '../../../apps/web/build/presentationCatalogCodec.mjs';
import {compactPresentationCatalog} from '../../../apps/web/build/compactPresentationCatalog.ts';
import {deflatePresentation} from '../../../apps/web/build/presentationDeflate.mjs';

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
const bitWriter=()=>{
  const stream:number[]=[];
  return {bits:(value:number,count:number)=>{for(let bit=0;bit<count;bit++)stream.push(value>>>bit&1);},code:(value:number,count:number)=>{for(let bit=count-1;bit>=0;bit--)stream.push(value>>>bit&1);},finish:()=>Array.from({length:Math.ceil(stream.length/8)},(_,index)=>stream.slice(index*8,index*8+8).reduce((value,bit,offset)=>value+(bit<<offset),0))};
};
// Independent fixed-Huffman writer uses the four literal-code ranges from RFC1951.
type FixedToken=number|{length:number;lengthValue?:number;lengthBits?:number;distance:number;distanceValue?:number;distanceBits?:number};
const fixed=(tokens:FixedToken[])=>{
  const writer=bitWriter();writer.bits(1,1);writer.bits(1,2);
  const code=(symbol:number)=>{if(symbol<144)writer.code(48+symbol,8);else if(symbol<256)writer.code(400+symbol-144,9);else if(symbol<280)writer.code(symbol-256,7);else writer.code(192+symbol-280,8);};
  for(const token of tokens){if(typeof token==='number')code(token);else{code(token.length);writer.bits(token.lengthValue??0,token.lengthBits??0);writer.code(token.distance,5);writer.bits(token.distanceValue??0,token.distanceBits??0);}}
  return writer.finish();
};
const dynamicHeader=(lengths:number[],literalCount=257)=>{const writer=bitWriter();writer.bits(1,1);writer.bits(2,2);writer.bits(literalCount-257,5);writer.bits(0,5);writer.bits(lengths.length-4,4);for(const n of lengths)writer.bits(n,3);return writer;};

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
test('hand-authored stored/fixed blocks and overlapping short/long distances decode exactly',()=>{
  assert.equal(decodeCatalogPayload(frame(3,[1,3,0,252,255,97,98,99])),'abc');
  assert.equal(decodeCatalogPayload(frame(3,fixed([97,98,99,256]))),'abc');
  assert.equal(decodeCatalogPayload(frame(7,fixed([97,{length:260,distance:0},256]))),'aaaaaaa');
  assert.equal(decodeCatalogPayload(frame(515,fixed([...Array<number>(257).fill(97),{length:285,distance:16,distanceBits:7},256]))),'a'.repeat(515));
  assert.equal(decodeCatalogPayload(frame(0,[3,0])),'');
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
  assert.throws(()=>decodeCatalogPayload(frame(0,fixed([97,256]))),/literal/);
  assert.throws(()=>decodeCatalogPayload(frame(1,fixed([97,{length:260,distance:0},256]))),/match/);
  assert.throws(()=>decodeCatalogPayload(frame(0,[1,1,0,254,255,97])),/stored block/);
});
test('truncated literal/copy bits, impossible distances and incomplete output fail',()=>{
  const packed=fixed([97,{length:260,distance:0},256]);
  for(let end=0;end<packed.length;end++)assert.throws(()=>decodeCatalogPayload(frame(7,packed.slice(0,end))));
  assert.throws(()=>decodeCatalogPayload(frame(3,fixed([{length:257,distance:0},256]))),/match/);
  assert.throws(()=>decodeCatalogPayload(frame(8,packed)),/Incomplete/);
});
test('invalid UTF-8 and encoder oversized/unpaired-surrogate input fail explicitly',()=>{
  assert.throws(()=>decodeCatalogPayload(frame(1,[1,1,0,254,255,255])),/encoded data|encoding/i);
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
test('production plugin leaves numerical modules untouched and shares a single decoder',()=>{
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

test('independent native DEFLATE decodes pure-JavaScript writer output at byte/window/length boundaries',()=>{
  let state=7319;const random=(length:number)=>Uint8Array.from({length},()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state>>>24;});
  const cases=[new Uint8Array(),random(1),random(257),random(32768),random(65535),random(65536),random(262144),new Uint8Array(262144).fill(65),Buffer.from(JSON.stringify(DISPLAY_LABELS))];
  for(let size=3;size<=258;size++)cases.push(Uint8Array.from({length:size},(_,i)=>65+i%3));
  for(const bytes of cases){const packed=deflatePresentation(bytes);assert.deepEqual(inflateRawSync(packed),Buffer.from(bytes));assert.deepEqual(deflatePresentation(bytes),packed);}
  assert.throws(()=>deflatePresentation(new Uint8Array(262145)),/input bytes/);
});

test('bounded browser decoder accepts independently generated stored/fixed/dynamic native blocks',()=>{
  const cases=['','plain independent text','a'.repeat(65536),'İstanbul München 雪🙂'.repeat(400),JSON.stringify(DISPLAY_LABELS)];
  for(const text of cases)for(const options of [{level:0},{level:9,strategy:constants.Z_FIXED},{level:9}]){
    const bytes=Buffer.from(text),packed=deflateRawSync(bytes,options);assert.equal(decodeCatalogPayload(frame(bytes.length,[...packed])),text);
  }
});

test('reserved block, literal and distance codes are rejected independently of encoder',()=>{
  assert.throws(()=>decodeCatalogPayload(frame(0,[7])),/block type/);
  assert.throws(()=>decodeCatalogPayload(frame(0,fixed([286,256]))),/length code/);
  assert.throws(()=>decodeCatalogPayload(frame(4,fixed([97,{length:257,distance:30},256]))),/distance code/);
  assert.throws(()=>decodeCatalogPayload(frame(3,[1,3,0,253,255,97,98,99])),/stored block/);
});

test('dynamic trees reject oversubscription, missing trees and invalid literal counts',()=>{
  for(const [lengths,pattern] of [[[1,1,1,0],/Oversubscribed/],[[0,0,0,0],/Missing/],[[0,0,1,0],/Incomplete/]] as const)assert.throws(()=>decodeCatalogPayload(frame(0,dynamicHeader([...lengths]).finish())),pattern);
  assert.throws(()=>decodeCatalogPayload(frame(0,dynamicHeader([0,0,0,0],288).finish())),/literal count/);
});

test('dynamic length repeats reject missing predecessors, overflow and missing end code',()=>{
  const missing=dynamicHeader([1,0,0,1]);missing.code(1,1);assert.throws(()=>decodeCatalogPayload(frame(0,missing.finish())),/repeated length/);
  const overflow=dynamicHeader([0,0,1,1]);overflow.code(1,1);overflow.bits(127,7);overflow.code(1,1);overflow.bits(127,7);assert.throws(()=>decodeCatalogPayload(frame(0,overflow.finish())),/length repeat/);
  const end=dynamicHeader([0,0,1,1]);end.code(1,1);end.bits(127,7);end.code(1,1);end.bits(109,7);assert.throws(()=>decodeCatalogPayload(frame(0,end.finish())),/end code/);
});

test('every truncation of an independently compressed dynamic stream and trailing bytes fails',()=>{
  const text='One independent dynamic tree. İstanbul München 雪🙂. '.repeat(80),bytes=Buffer.from(text),packed=deflateRawSync(bytes,{level:9});
  assert.equal(packed[0]>>>1&3,2,'Fixture actually has a dynamic tree');
  for(let end=0;end<packed.length;end++)assert.throws(()=>decodeCatalogPayload(frame(bytes.length,[...packed.subarray(0,end)])));
  assert.throws(()=>decodeCatalogPayload(frame(bytes.length,[...packed,0])),/trailing/);
  assert.throws(()=>decodeCatalogPayload(frame(0,[3,128])),/trailing/);
});
