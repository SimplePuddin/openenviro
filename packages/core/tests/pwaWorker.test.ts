import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash,webcrypto} from 'node:crypto'
import {runInNewContext} from 'node:vm'
import {renderWorker,type Shell} from '../../../apps/web/build/pwaShell.ts'
const template=await readFile(new URL('../../../apps/web/build/openenviro-sw.txt',import.meta.url),'utf8')
const root='https://example.test/openenviro/'
const bodies:Record<string,string>={'index.html':'hello','assets/main.js':'console.log(1)'}
const shell:Shell={version:'test-v1',entries:Object.entries(bodies).map(([path,body])=>({path,size:Buffer.byteLength(body),sha256:createHash('sha256').update(body).digest('hex')}))}
const prefix='openenviro-shell-v1:'+root+':'
function fixture(corrupt:boolean|'same-size'=false) {
  const listeners:Record<string,(e:Record<string,unknown>)=>void>={}
  const stores=new Map<string,Map<string,Response>>()
  let claimed=false,fetches=0
  const caches={
    open:async(name:string)=>{if(!stores.has(name))stores.set(name,new Map());const store=stores.get(name)!;return {put:async(k:string,v:Response)=>{store.set(k,v)},match:async(k:string)=>store.get(k)?.clone()}},
    keys:async()=>[...stores.keys()],delete:async(name:string)=>stores.delete(name)
  }
  const fetch=async(url:unknown)=>{fetches++;const key=String(url).replace(root,'');return new Response(corrupt&&key==='assets/main.js'?(corrupt==='same-size'?'x'+bodies[key].slice(1):'bad'):bodies[key]??'network')}
  runInNewContext(renderWorker(template,shell),{URL,Uint8Array,Map,Array,btoa,crypto:webcrypto,caches,fetch,self:{registration:{scope:root},clients:{claim:async()=>{claimed=true}},addEventListener:(name:string,handler:(e:Record<string,unknown>)=>void)=>{listeners[name]=handler}}})
  function life(name:string){let work:Promise<unknown>|undefined;listeners[name]({waitUntil:(p:Promise<unknown>)=>{work=p}});assert.ok(work);return work}
  function request(url:string,mode='cors',method='GET') {let response:Promise<Response>|undefined;listeners.fetch({request:{url,mode,method},respondWith:(p:Promise<Response>)=>{response=p}});return response}
  return {life,request,stores,claimed:()=>claimed,fetches:()=>fetches}
}
test('Install verifies and caches all shell entries',async()=>{const f=fixture();await f.life('install');assert.equal(f.stores.get(prefix+shell.version)?.size,2);assert.equal(f.fetches(),2)})
test('Integrity failure cannot leave a partial shell',async()=>{const f=fixture(true);await assert.rejects(f.life('install'),/integrity mismatch/);assert.equal(f.stores.size,0)})
test('Root navigation with query uses the matching cached index',async()=>{const f=fixture();await f.life('install');assert.equal(await (await f.request(root+'?ref=local','navigate'))?.text(),'hello');assert.equal(f.fetches(),2)})
test('Known hashed asset is returned from cache',async()=>{const f=fixture();await f.life('install');assert.equal(await (await f.request(root+'assets/main.js'))?.text(),bodies['assets/main.js']);assert.equal(f.fetches(),2)})
test('Unknown, foreign, non-GET and other-app requests are not intercepted',()=>{const f=fixture();for(const args of [[root+'unknown'],['https://foreign.test/a'],['https://example.test/another/index.html'],[root+'assets/main.js','cors','POST'],[root+'assets/main.js?q=1']])assert.equal(f.request(args[0],args[1],args[2]),undefined)})
test('Activation deletes only old caches within the same application scope',async()=>{const f=fixture();await f.life('install');f.stores.set(prefix+'old',new Map());f.stores.set('unrelated-cache',new Map());f.stores.set('openenviro-shell-v1:https://example.test/other/:old',new Map());await f.life('activate');assert.equal(f.stores.has(prefix+'old'),false);assert.ok(f.stores.has(prefix+shell.version));assert.ok(f.stores.has('unrelated-cache'));assert.ok(f.stores.has('openenviro-shell-v1:https://example.test/other/:old'));assert.ok(f.claimed())})
test('A failed new version preserves an old working cache',async()=>{const f=fixture(true);f.stores.set(prefix+'old-version',new Map());f.stores.set('other-app',new Map());await assert.rejects(f.life('install'),/integrity mismatch/);assert.ok(f.stores.has(prefix+'old-version'));assert.ok(f.stores.has('other-app'));assert.equal(f.stores.has(prefix+shell.version),false)})

test("Same-size tampering is rejected by full SHA-256 and old cache survives",async()=>{const f=fixture("same-size");f.stores.set(prefix+"old",new Map());await assert.rejects(f.life("install"),/integrity mismatch/);assert.ok(f.stores.has(prefix+"old"));assert.equal(f.stores.has(prefix+shell.version),false)})
