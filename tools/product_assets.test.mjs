import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {checkProductAssets,PRODUCT_BUDGETS} from './product_assets.mjs'
const p='/openenviro/'
const index=()=>({lang:'en',title:'OpenEnviro',roots:1,description:'OpenEnviro is an open-source engineering and education tool.',viewport:'width=device-width, initial-scale=1.0',noscript:true,ogTitle:'OpenEnviro',ogDescription:'Environmental engineering',ogImage:'https://simplepuddin.github.io/openenviro/icons/icon-512.png',scripts:[{type:'module',src:p+'assets/main.js'}],links:[{rel:'modulepreload',href:p+'assets/vendor.js'},{rel:'stylesheet',href:p+'assets/main.css'},{rel:'manifest',href:p+'manifest.webmanifest'},{rel:'canonical',href:'https://simplepuddin.github.io/openenviro/'}]})
const files=()=>new Map([['assets/main.js',Buffer.alloc(100,65)],['assets/vendor.js',Buffer.alloc(200,66)],['assets/lazy.js',Buffer.alloc(400,67)],['assets/main.css',Buffer.alloc(20)],['manifest.webmanifest',Buffer.alloc(20)],['index.html',Buffer.alloc(50)]])
test('initial vs lazy bytes are counted separately',()=>{const r=checkProductAssets(index(),files());assert.equal(r.initialRaw,300);assert.equal(r.largestJS,400);assert.equal(r.offlineBytes,790);assert.ok(r.initialGzip>0)})
for(const key of Object.keys(PRODUCT_BUDGETS))test('reject overrun '+key,()=>assert.throws(()=>checkProductAssets(index(),files(),{...PRODUCT_BUDGETS,[key]:1}),/budget exceeded/))
test('external script fails',()=>{const i=index();i.scripts[0].src='https://example.org/main.js';assert.throws(()=>checkProductAssets(i,files()),/External/ )})
test('external stylesheet fails',()=>{const i=index();i.links[1].href='https://example.org/x.css';assert.throws(()=>checkProductAssets(i,files()),/External/)})
test('missing script fails',()=>{const f=files();f.delete('assets/main.js');assert.throws(()=>checkProductAssets(index(),f),/Missing startup/)})
test('duplicate startup reference fails',()=>{const i=index();i.links.push(i.links[0]);assert.throws(()=>checkProductAssets(i,files()),/inventory/)})
test('inline script fails',()=>{const i=index();i.scripts[0].src=null;assert.throws(()=>checkProductAssets(i,files()),/script/)})
test('no script explanation fails',()=>assert.throws(()=>checkProductAssets({...index(),noscript:false},files()),/metadata/))
test('no social metadata fails',()=>assert.throws(()=>checkProductAssets({...index(),ogTitle:''},files()),/metadata/))
test('restricted zoom fails',()=>assert.throws(()=>checkProductAssets({...index(),viewport:'width=device-width,initial-scale=1,maximum-scale=1'},files()),/viewport/))
test('canonical is metadata, not an external fetch',()=>assert.doesNotThrow(()=>checkProductAssets(index(),files())))
test('wrong canonical fails',()=>{const i=index();i.links.at(-1).href='https://example.org/';assert.throws(()=>checkProductAssets(i,files()))})
const dataFixture=()=>{
  const i=index(),f=files(),name='assets/catalog-startup.oe-data',lazy='assets/catalog-lazy.oe-data'
  f.set('assets/main.js',Buffer.from('await load(`'+p+name+'`);'));f.set(name,Buffer.from(Array.from({length:1000},(_,n)=>n%251)))
  f.set('assets/lazy.js',Buffer.from('await load("'+p+lazy+'");'));f.set(lazy,Buffer.alloc(250))
  i.links.push({rel:'preload',as:'fetch',href:p+name,presentationData:'startup'})
  return {i,f,name,lazy}
}
test('initial binary catalog bytes count in raw and gzip while lazy catalogs remain in full offline bytes',()=>{
  const {i,f,name}=dataFixture(),r=checkProductAssets(i,f),initial=['assets/main.js','assets/vendor.js',name]
  assert.equal(r.initialRaw,initial.reduce((n,k)=>n+f.get(k).length,0));assert.equal(r.initialGzip,initial.reduce((n,k)=>n+gzipSync(f.get(k),{level:9}).length,0))
  assert.equal(r.offlineBytes,[...f.values()].reduce((n,b)=>n+b.length,0));assert.equal(r.initialPresentationFiles,1);assert.equal(r.initialPresentationBytes,1000)
})
test('initial module data cannot be omitted, duplicated or disguised as a different preload',()=>{
  for(const change of [i=>i.links.pop(),i=>i.links.push(i.links.at(-1)),i=>delete i.links.at(-1).presentationData,i=>i.links.at(-1).as='script',i=>i.links.at(-1).rel='prefetch']){
    const {i,f}=dataFixture();change(i);assert.throws(()=>checkProductAssets(i,f),/presentation data/i)
  }
})
test('preloading an unreferenced or lazy catalog cannot substitute for initial module dependencies',()=>{
  const {i,f,lazy}=dataFixture();i.links.at(-1).href=p+lazy;assert.throws(()=>checkProductAssets(i,f),/inventory differs/)
})
test('data dependencies must exist and remain local production resources',()=>{
  const {i,f,name}=dataFixture();f.delete(name);assert.throws(()=>checkProductAssets(i,f),/Missing startup/)
  const other=dataFixture();other.f.set('assets/main.js',Buffer.from('await load("https://example.org/catalog.oe-data")'));assert.throws(()=>checkProductAssets(other.i,other.f),/External startup/)
})
test('initial data participates in each unchanged startup budget limit',()=>{
  for(const key of ['initialRaw','initialGzip']){
    const {i,f,name}=dataFixture(),initial=['assets/main.js','assets/vendor.js'],jsOnly=initial.reduce((n,k)=>n+(key==='initialRaw'?f.get(k).length:gzipSync(f.get(k),{level:9}).length),0)
    assert.ok(f.get(name).length>0);assert.throws(()=>checkProductAssets(i,f,{...PRODUCT_BUDGETS,[key]:jsOnly}),/budget exceeded/)
  }
})
