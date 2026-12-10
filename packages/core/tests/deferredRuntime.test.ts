import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assertDeferredRuntime} from '../../../apps/web/build/deferredRuntime.mjs'
const target='packages/core/src/heavy.ts'
const chunk=(fileName:string,imports:string[]=[],isEntry=false,modules:Record<string,{renderedLength:number}>={})=>({type:'chunk',fileName,imports,isEntry,modules})
function fixture(){return {main:chunk('main.js',['common.js'],true),common:chunk('common.js'),lazy:chunk('lazy.js',['common.js'],false,{'C:\\repo\\packages\\core\\src\\heavy.ts?raw':{renderedLength:42}})}}
test('Deferred closure accepts an emitted module outside static entry dependencies',()=>assert.doesNotThrow(()=>assertDeferredRuntime(fixture(),[target])))
test('Deferred closure rejects an indirectly eager runtime',()=>{const b=fixture();b.common.imports.push('lazy.js');assert.throws(()=>assertDeferredRuntime(b,[target]),/startup static graph/)})
test('Deferred closure refuses absent runtime metadata',()=>{const b=fixture();assert.throws(()=>assertDeferredRuntime(b,['missing.ts']),/Missing deferred/);delete b.lazy.modules[Object.keys(b.lazy.modules)[0]];assert.throws(()=>assertDeferredRuntime(b,[target]),/Missing deferred/)})
test('Deferred closure checks every entry and refuses unresolved static dependencies',()=>{const b=fixture();b.lazy.isEntry=true;assert.throws(()=>assertDeferredRuntime(b,[target]),/startup static graph/);b.lazy.isEntry=false;b.main.imports.push('missing.js');assert.throws(()=>assertDeferredRuntime(b,[target]),/Unresolved static chunk/)})
test('Deferred closure refuses a bundle without an entry',()=>{const b=fixture();b.main.isEntry=false;assert.throws(()=>assertDeferredRuntime(b,[target]),/Missing production entry/)})
