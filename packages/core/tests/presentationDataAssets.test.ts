import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inflateRawSync} from 'node:zlib';
import {catalogPayloadBytes,compactPresentationAssets,compilePresentationAssets,presentationDataModule} from '../../../apps/web/build/compactPresentationAssets.mjs';
import {CATALOG_DECODER_MODULE,catalogDecoderModule,encodeCatalogPayload} from '../../../apps/web/build/presentationCatalogCodec.mjs';

const source=(value:unknown)=>'import {decodeCatalogPayload as unpack} from '+JSON.stringify(CATALOG_DECODER_MODULE)+';\nconst catalog=JSON.parse(unpack('+JSON.stringify(encodeCatalogPayload(JSON.stringify(value)))+'));\n';
const nativeDecode=(bytes:Uint8Array)=>{
  const raw=inflateRawSync(bytes.subarray(4));assert.equal(raw.length,new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0));return new TextDecoder('utf-8',{fatal:true}).decode(raw);
};
let serial=0;
const dataUrl=(text:string)=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64');
const runtime=()=>import(dataUrl(presentationDataModule().replace(JSON.stringify(CATALOG_DECODER_MODULE),JSON.stringify(dataUrl(catalogDecoderModule())))+'\n// isolated '+serial++));
const response=(bytes:Uint8Array)=>({ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
async function fetchFixture(run:(set:(fn:(url:string)=>unknown)=>void)=>Promise<void>){
  const original=Object.getOwnPropertyDescriptor(globalThis,'fetch');
  try{await run(fn=>Object.defineProperty(globalThis,'fetch',{configurable:true,value:fn}));}
  finally{if(original)Object.defineProperty(globalThis,'fetch',original);else Reflect.deleteProperty(globalThis,'fetch');}
}

test('binary catalog framing preserves every UTF-8 JSON byte through an independent native decoder',()=>{
  for(const value of [['İstanbul','Süzüntü','Wasser','雪','</script>'],{text:'line\r\nbreak',nested:[true,null,1e-12,-0,{}]},Array.from({length:4096},(_,i)=>['repeated label',i])]){
    const text=JSON.stringify(value),encoded=encodeCatalogPayload(text),bytes=catalogPayloadBytes(encoded);
    assert.equal(nativeDecode(bytes),text);assert.deepEqual(JSON.parse(nativeDecode(bytes)),JSON.parse(text));assert.ok(bytes.length<encoded.length);
  }
});

test('only fixed generated decoder declarations become module-awaited data dependencies',()=>{
  const input=source({en:'Water',tr:'Su',de:'Wasser'})+'export function calculate(x:number){return x*3;}\nconst dynamic=JSON.parse(unpack(userPayload));\n';
  const emitted:Uint8Array[]=[],result=compilePresentationAssets(input,'catalog.ts',b=>{emitted.push(b);return 'one';});assert.ok(result);
  assert.match(result.code,/const catalog=await __oeLoadPresentationData\(import\.meta\.ROLLUP_FILE_URL_one\)/);assert.ok(result.code.includes('return x*3;'));assert.ok(result.code.includes('JSON.parse(unpack(userPayload))'));
  assert.deepEqual(JSON.parse(nativeDecode(emitted[0])),{en:'Water',tr:'Su',de:'Wasser'});assert.equal(emitted.length,1);
  assert.equal(compilePresentationAssets('const input=JSON.parse(userPayload);','ordinary.ts',()=>{throw Error('not data');}),null);
  assert.equal(compilePresentationAssets(input.replaceAll('\n','\r\n'),'catalog.ts',b=>{assert.deepEqual(b,emitted[0]);return 'one';})?.code.replaceAll('\r\n','\n'),result.code);
});

test('dynamic execution and malformed generated payloads cannot be silently converted',()=>{
  const fixed=source({one:1}),call=fixed.slice(fixed.indexOf('const catalog='));
  assert.throws(()=>compilePresentationAssets(fixed.slice(0,fixed.indexOf('const catalog='))+'function runtime(){'+call+'}','catalog.ts',()=>''),/top-level declaration/);
  assert.throws(()=>compilePresentationAssets(fixed.replace(/unpack\("[^"]+"\)/,'unpack("bad")'),'catalog.ts',()=>''));
  assert.throws(()=>catalogPayloadBytes('bad'));
});

test('equal payloads share a fetch but preserve distinct declaration objects',async()=>fetchFixture(async set=>{
  let requests=0;const expected={labels:['one','two']};set(async()=>{requests++;return response(catalogPayloadBytes(encodeCatalogPayload(JSON.stringify(expected))));});
  const m=await runtime(),[a,b]=await Promise.all([m.loadPresentationData('/data'),m.loadPresentationData('/data')]);assert.deepEqual(a,expected);assert.deepEqual(b,expected);assert.notEqual(a,b);assert.notEqual(a.labels,b.labels);
  a.labels[0]='changed';assert.equal(b.labels[0],'one');assert.equal(requests,1);
}));

test('data loading rejects HTTP errors, truncation, oversized input and non-JSON content',async()=>{
  for(const value of [{ok:false},response(new Uint8Array([0,0,0])),response(new Uint8Array(266241)),response(catalogPayloadBytes(encodeCatalogPayload('not JSON')))])await fetchFixture(async set=>{set(async()=>value);const m=await runtime();await assert.rejects(m.loadPresentationData('/bad'));});
});

test('ordered output preloads exact initial literal dependencies and keeps lazy data separate',()=>{
  const plugin=compactPresentationAssets(),assets:{name:string;source:Uint8Array;ref:string}[]=[],ctx={emitFile(asset:{name:string;source:Uint8Array}){const ref='asset'+assets.length;assets.push({...asset,ref});return ref;},getFileName(ref:string){const asset=assets.find(x=>x.ref===ref);assert.ok(asset);return 'assets/'+asset.name;}};
  const call=(name:string,...args:unknown[])=>Reflect.apply((plugin as unknown as Record<string,(...values:unknown[])=>unknown>)[name],ctx,args);
  call('configResolved',{base:'/openenviro/'});call('transform',source({one:1}),'one.ts');call('transform',source({one:1}),'same.ts');call('transform',source({two:2}),'two.ts');assert.equal(assets.length,2);
  const initial='/openenviro/'+ctx.getFileName(assets[0].ref),lazy='/openenviro/'+ctx.getFileName(assets[1].ref);
  const html={type:'asset',fileName:'index.html',source:'<head><script type="module" src="/openenviro/assets/main.js"></script><link rel="modulepreload" href="/openenviro/assets/shared.js"></head>'};
  const bundle={'index.html':html,'assets/main.js':{type:'chunk',code:'await get('+JSON.stringify(initial)+');'},'assets/shared.js':{type:'chunk',code:'const unrelated='+JSON.stringify('prefix '+lazy+' suffix')+';'},'assets/lazy.js':{type:'chunk',code:'await get('+JSON.stringify(lazy)+');'}};
  const hook=plugin.generateBundle;if(!hook||typeof hook==='function')throw Error('Expected ordered output hook');Reflect.apply(hook.handler,ctx,[{},bundle,false]);
  assert.equal((html.source.match(/data-oe-presentation-data="startup"/g)||[]).length,1);assert.ok(html.source.includes('as="fetch" href="'+initial+'"'));assert.ok(!html.source.includes(lazy));
});
