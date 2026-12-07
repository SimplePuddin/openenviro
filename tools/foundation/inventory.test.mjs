import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { cycles, inspectTs } from './inventory.mjs';
const ts=createRequire(resolve('apps/web/package.json'))('typescript');
test('AST inventory finds state, controls, relative imports, public functions and storage',()=>{
 const r=inspectTs(ts,'apps/web/src/Test.tsx',`import type { X } from './x'; import { y } from './y'; export function Lab(){ const [a,setA]=useState('2'); localStorage.setItem('scenario',a); return <input id="rate" value={a} onChange={setA}/> }`);
 assert.deepEqual(r.imports.map(x=>[x.target,x.kind]),[['./x','type-only'],['./y','static']]);assert.equal(r.state[0].initializer,"'2'");assert.equal(r.controls[0].attributes.id,'"rate"');assert.equal(r.storage[0].key,'scenario');assert.equal(r.exports[0].name,'Lab');assert.equal(r.parseDiagnostics.length,0);
});
test('dynamic storage keys and imports remain review leads',()=>{const r=inspectTs(ts,'a.ts',`const key='x'; sessionStorage.getItem(key); import(path); import('./literal');`);assert.equal(r.storage[0].key,null);assert.equal(r.imports[0].target,null);assert.equal(r.imports[1].target,'./literal');});
test('cycle witnesses distinguish acyclic and cyclic paths',()=>{assert.deepEqual(cycles(new Map([['a',['b']],['b',[]]])),[]);assert.deepEqual(cycles(new Map([['a',['b']],['b',['a']],['self',['self']]])),['a -> b','self']);});
