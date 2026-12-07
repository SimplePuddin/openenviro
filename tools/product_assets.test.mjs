import test from 'node:test'
import assert from 'node:assert/strict'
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
