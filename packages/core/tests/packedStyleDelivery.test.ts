import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {PACKED_STYLE_GROUPS,STYLE_RUNTIME,compactStyleDelivery,encodeStyleGroup,styleRuntimeModule} from '../../../apps/web/build/compactStyleDelivery.mjs';
import {CATALOG_DECODER_MODULE,catalogDecoderModule} from '../../../apps/web/build/presentationCatalogCodec.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const read=(path:string)=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
const nativeDecode=(data:Uint8Array)=>{
  const raw=inflateRawSync(data.subarray(4));
  assert.equal(raw.length,new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(0));
  return new TextDecoder('utf-8',{fatal:true}).decode(raw);
};
const nativeEncode=(text:string)=>{
  const raw=Buffer.from(text),payload=deflateRawSync(raw),out=Buffer.alloc(4+payload.length);out.writeUInt32BE(raw.length);payload.copy(out,4);return out;
};
const hooks=(readSource:(path:string)=>string=read)=>{
  const plugin=compactStyleDelivery({root,readSource}),assets:{name:string;source:Uint8Array;ref:string}[]=[];
  const ctx={emitFile(asset:{name:string;source:Uint8Array}){const ref='asset'+assets.length;assets.push({...asset,ref});return ref;},getFileName(ref:string){const asset=assets.find(x=>x.ref===ref);assert.ok(asset);return 'assets/'+asset.name;}};
  const call=(name:string,...args:unknown[])=>{const hook=(plugin as unknown as Record<string,unknown>)[name];assert.equal(typeof hook,'function');return Reflect.apply(hook as (...values:unknown[])=>unknown,ctx,args) as string|null;};
  const style=(relative:string)=>call('resolveId','./'+relative,root+'apps/web/src/entry.ts')!;
  return {plugin,assets,ctx,call,style};
};
let serial=0;
const dataUrl=(text:string)=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64');
const runtime=()=>import(dataUrl(styleRuntimeModule().replace(JSON.stringify(CATALOG_DECODER_MODULE),JSON.stringify(dataUrl(catalogDecoderModule())))+'\n// isolated '+serial++));
const response=(bytes:Uint8Array)=>({ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
async function browserFixture(run:(args:{elements:Record<string,unknown>[];fetches:string[];setFetch:(fn:(url:string)=>unknown)=>void;meta:{nonce:string;getAttribute:(name:string)=>string|null}})=>Promise<void>){
  const originals={fetch:Object.getOwnPropertyDescriptor(globalThis,'fetch'),document:Object.getOwnPropertyDescriptor(globalThis,'document')};
  const elements:Record<string,unknown>[]=[],fetches:string[]=[];let request:(url:string)=>unknown=()=>{throw Error('Unexpected request');};
  const meta={nonce:'nonce-test',getAttribute:(name:string)=>name==='nonce'?'fallback-nonce':null};
  Object.defineProperty(globalThis,'fetch',{configurable:true,value:(url:string)=>{fetches.push(url);return request(url);}});
  Object.defineProperty(globalThis,'document',{configurable:true,value:{
    createElement(tag:string){assert.equal(tag,'style');return {dataset:{},setAttribute(name:string,value:string){this[name as keyof typeof this]=value as never;}};},
    querySelector(selector:string){assert.equal(selector,'meta[property=csp-nonce]');return meta;},
    head:{append(element:Record<string,unknown>){elements.push(element);}},
  }});
  try{await run({elements,fetches,setFetch:fn=>{request=fn;},meta});}
  finally{for(const [name,descriptor] of Object.entries(originals)){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else Reflect.deleteProperty(globalThis,name);}}
}

test('packed production groups preserve every CSS rule and Unicode byte through an independent DEFLATE decoder',()=>{
  let count=0;
  for(const paths of Object.values(PACKED_STYLE_GROUPS)){
    const names=paths.map(p=>'apps/web/src/'+p),binary=encodeStyleGroup(names,read);
    assert.deepEqual(JSON.parse(nativeDecode(binary)),names.map(name=>[name,read(name).replace(/\r\n/g,'\n')]));
    count+=names.length;
  }
  assert.equal(count,26);
  const special='@media (max-width:39rem){.a::before{content:"İstanbul 雪 </style><script>never()</script>"}}\n@keyframes spin{to{transform:rotate(1turn)}}\n@font-face{font-family:sample;src:local(Arial)}\n';
  assert.deepEqual(JSON.parse(nativeDecode(encodeStyleGroup(['special.css'],()=>special))),[['special.css',special]]);
});

test('packed bytes are deterministic with LF/CRLF sources and fixed source order',()=>{
  for(const paths of Object.values(PACKED_STYLE_GROUPS)){
    const names=paths.map(p=>'apps/web/src/'+p),expected=encodeStyleGroup(names,read);
    assert.deepEqual(encodeStyleGroup(names,p=>read(p).replace(/\r?\n/g,'\r\n')),expected);
    assert.deepEqual(encodeStyleGroup(names,read),expected);
  }
});

test('native base CSS and all unlisted URL or inline CSS imports stay with Vite',()=>{
  const h=hooks();assert.equal(h.plugin.apply,'build');assert.equal(h.plugin.enforce,'pre');
  for(const name of ['./index.css','./App.css','./unknown.css','./workspace.css?url','./workspace.css?inline','./workspace.css?direct'])assert.equal(h.call('resolveId',name,root+'apps/web/src/entry.ts'),null,name);
  assert.equal(h.call('resolveId','./workspace.css',undefined),null);
  for(const source of ['@import "other.css";','.icon{background:url(../icons.svg#water)}','.font{src:url(data:font/woff2;base64,AA==)}'])assert.throws(()=>encodeStyleGroup(['known.css'],()=>source),/native CSS URL processing/);
});

test('fixed style modules await installation, share only their own asset and resolve Windows spelling',()=>{
  const h=hooks(),ids=['workspace.css','designTheme.css','components/engineeringAcademy.css'].map(p=>h.style(p));
  for(const id of ids){const code=h.call('load',id)!;assert.match(code,/^import \{installStyle\}/);assert.match(code,/\nawait installStyle\(/);}
  assert.equal(h.assets.length,2);assert.deepEqual(h.assets.map(x=>x.name),['styles-startup.oe-css','styles-academy.oe-css']);
  assert.equal(h.call('resolveId','./workspace.css',(root+'apps/web/src/entry.ts').replaceAll('/','\\')),h.style('workspace.css'));
  assert.equal(h.call('load','other'),null);assert.equal(h.call('resolveId',STYLE_RUNTIME),'\0'+STYLE_RUNTIME);
  assert.equal(h.call('load','\0'+STYLE_RUNTIME),styleRuntimeModule());
});

test('source changes during a build fail before stale style data is emitted',()=>{
  let changed=false;const h=hooks(path=>read(path)+(changed&&path.endsWith('/workspace.css')?'\n.changed{color:red}':''));
  const id=h.style('workspace.css');changed=true;assert.throws(()=>h.call('load',id),/changed during the build/);assert.equal(h.assets.length,0);
});

test('production HTML preloads only startup style data and retains the native stylesheet',()=>{
  const h=hooks();h.call('configResolved',{base:'/openenviro/'});h.call('load',h.style('workspace.css'));h.call('load',h.style('components/policyComparison.css'));
  const html={type:'asset',fileName:'index.html',source:'<head><link rel="stylesheet" href="/openenviro/base.css"></head><body></body>'};
  const hook=h.plugin.generateBundle;if(!hook||typeof hook==='function')throw Error('Expected ordered output hook');
  Reflect.apply(hook.handler,h.ctx,[{}, {'index.html':html},false]);
  assert.ok(html.source.includes('<link rel="stylesheet" href="/openenviro/base.css">'));
  assert.ok(html.source.includes('<link rel="preload" as="fetch" href="/openenviro/assets/styles-startup.oe-css" crossorigin>'));
  assert.ok(!html.source.includes('styles-policy'));
});

test('runtime uses one fetch for a group and installs each imported style exactly once',async()=>browserFixture(async({elements,fetches,setFetch})=>{
  const payload=nativeEncode(JSON.stringify([['a','a{color:red}'],['b','b{color:blue}']]));setFetch(async()=>response(payload));
  const r=await runtime(),first=r.installStyle('a','same-group',0);assert.equal(r.installStyle('a','same-group',0),first);
  await Promise.all([first,r.installStyle('b','same-group',1)]);
  assert.deepEqual(fetches,['same-group']);assert.deepEqual(elements.map(e=>e.textContent),['a{color:red}','b{color:blue}']);
  assert.throws(()=>r.installStyle('a','different-group',0),/Conflicting/);
}));

test('reverse network completion preserves import order and resolves only after styles are attached',async()=>browserFixture(async({elements,setFetch})=>{
  const pending=new Map<string,(r:unknown)=>void>();setFetch(url=>new Promise(resolve=>pending.set(url,resolve)));
  const r=await runtime(),a=r.installStyle('a','first',0),b=r.installStyle('b','second',0);
  pending.get('second')!(response(nativeEncode(JSON.stringify([['b','b{color:blue}']]))));
  await new Promise(resolve=>setImmediate(resolve));assert.equal(elements.length,0);
  pending.get('first')!(response(nativeEncode(JSON.stringify([['a','a{color:red}']]))));
  await a;assert.equal(elements[0].textContent,'a{color:red}');await b;
  assert.deepEqual(elements.map(e=>e.textContent),['a{color:red}','b{color:blue}']);
}));

test('runtime retains the Vite CSP nonce and treats CSS as inert text',async()=>browserFixture(async({elements,setFetch,meta})=>{
  const css='.a::before{content:"</style><script>throw Error(1)</script> 雪"}';setFetch(async()=>response(nativeEncode(JSON.stringify([['a',css],['b','b{}']]))));
  const r=await runtime();await r.installStyle('a','group',0);assert.equal(elements[0].nonce,'nonce-test');assert.equal(elements[0].textContent,css);assert.deepEqual(elements[0].dataset,{openenviroStyle:'a'});
  meta.nonce='';await r.installStyle('b','group',1);assert.equal(elements[1].nonce,'fallback-nonce');
}));

test('HTTP failure, corrupt payload, wrong shape and changed style identity fail closed',async()=>{
  const fixtures=[{ok:false},response(new Uint8Array([0,0,0])),response(new Uint8Array(266241)),response(nativeEncode('{}')),response(nativeEncode(JSON.stringify([['a',12]]))),response(nativeEncode(JSON.stringify([['other','a{}']])))];
  for(const fixture of fixtures)await browserFixture(async({elements,setFetch})=>{setFetch(async()=>fixture);const r=await runtime();await assert.rejects(r.installStyle('a','group',0));assert.equal(elements.length,0);});
});

test('native binary framing enforces expansion and exact stream limits',async()=>{
  const valid=nativeEncode(JSON.stringify([['a','a{}']]));const huge=Buffer.from(valid);huge.writeUInt32BE(262145);
  for(const bad of [huge,valid.subarray(0,-1),Buffer.concat([valid,Buffer.from([0])])])await browserFixture(async({elements,setFetch})=>{setFetch(async()=>response(bad));const r=await runtime();await assert.rejects(r.installStyle('a','group',0));assert.equal(elements.length,0);});
});

test('compressed style assets provide actual offline savings without omitting any known rule',()=>{
  let raw=0,packed=0;
  for(const paths of Object.values(PACKED_STYLE_GROUPS)){const names=paths.map(p=>'apps/web/src/'+p);raw+=names.reduce((sum,p)=>sum+Buffer.byteLength(read(p)),0);packed+=encodeStyleGroup(names,read).length;}
  assert.ok(raw-packed>65000,{raw,packed});assert.ok(raw<262144);assert.ok(!Object.values(PACKED_STYLE_GROUPS).flat().includes('index.css'));
});
