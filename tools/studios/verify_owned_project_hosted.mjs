/** Execute the actual emitted loader with genuine WebCrypto and deflate streams.
 * This is a transport/UI-state test, NOT a real browser acceptance result. */
import assert from 'node:assert/strict';
import {webcrypto,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import vm from 'node:vm';
const [staged,originalPath,...rest]=process.argv.slice(2);assert.ok(staged&&originalPath&&!rest.length,'Usage: verify_owned_project_hosted STAGED ORIGINAL_HTML');
const base=join(staged,'studios'),original=await readFile(originalPath),packed=await readFile(join(base,'own-project.oehtml')),launcher=await readFile(join(base,'own-project.html'),'utf8'),manifest=JSON.parse(await readFile(join(base,'manifest.json'),'utf8')),own=manifest.ownProject;
const sha=x=>createHash('sha256').update(x).digest('hex');assert.deepEqual(own.offlineHtml,{bytes:original.length,sha256:sha(original)});assert.equal(own.transport.sha256,sha(packed));assert.equal(own.sha256,sha(Buffer.from(launcher)));
const scripts=[...launcher.matchAll(/<script>([\s\S]*?)<\/script>/g)];assert.equal(scripts.length,1);const code=scripts[0][1],checks=[];const pass=n=>{checks.push(n);console.log('OWN HOSTED TRANSPORT PASS:',n);};
const corrupt=Buffer.from(packed);corrupt[20]^=1;
function fixture(queue,secure=true,hash='#en',streamType=DecompressionStream){const nodes=new Map(),requests=[],state={written:null,download:null,opened:0,closed:0,blob:null};
 const get=id=>{if(!nodes.has(id))nodes.set(id,{value:'',disabled:true,hidden:false,textContent:'',onclick:null,onchange:null});return nodes.get(id);};
 const document={documentElement:{lang:'en'},getElementById:get,body:{append(){}},createElement(tag){assert.equal(tag,'a');return {href:'',download:'',click(){state.download=this.download;},remove(){}};},open(){state.opened++;},write(text){state.written=Buffer.from(text);},close(){state.closed++;}};
 const ctx=vm.createContext({document,location:{hash},isSecureContext:secure,crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,DataView,Blob,DecompressionStream:streamType,btoa,URL:{createObjectURL(blob){state.blob=blob;return 'blob:fixture';},revokeObjectURL(){}},setTimeout(){},fetch:async(url,options)=>{requests.push({url,options});assert.ok(queue.length,'Unexpected fetch');const next=queue.shift();return typeof next==='function'?next():next;}});
 vm.runInContext(code,ctx,{filename:'actual-hosted-loader.js',timeout:2000});return {get,document,requests,state};}
const response=bytes=>({ok:true,body:new Blob([bytes]).stream()});
async function until(fn){for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('Loader fixture timed out');}
const ready=f=>until(()=>f.get('launch').disabled===false&&f.get('save-html').disabled===false),failed=f=>until(()=>f.get('retry').hidden===false&&f.get('launch').disabled&&f.get('save-html').disabled);
const f=fixture([response(packed)],true,'#tr');await ready(f);assert.equal(f.document.documentElement.lang,'tr');assert.equal(f.requests.length,1);assert.equal(f.requests[0].url,'own-project.oehtml?sha='+own.transport.sha256);assert.deepEqual(JSON.parse(JSON.stringify(f.requests[0].options)),{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});pass('Only the pinned program payload is requested');
f.get('save-html').onclick();assert.equal(f.state.download,'OpenEnviro_Own_Project_Workspace.html');assert.deepEqual(Buffer.from(await f.state.blob.arrayBuffer()),original);pass('Actual loader download blob equals accepted standalone HTML');
f.get('launch').onclick();assert.equal(f.state.opened,1);assert.equal(f.state.closed,1);assert.deepEqual(f.state.written,original);assert.equal(f.requests.length,1);pass('Actual loader opens the exact original program without another fetch');
for(const [name,bad] of [['Same-size corruption',response(corrupt)],['Truncation',response(packed.subarray(0,-1))],['Oversize',response(Buffer.concat([packed,Buffer.from([0])]))],['HTTP failure',{ok:false,body:null}],['Network error',()=>Promise.reject(Error('offline'))]]){const v=fixture([bad,response(packed)]);await failed(v);v.get('save-html').onclick();v.get('launch').onclick();assert.equal(v.state.download,null);assert.equal(v.state.written,null);await v.get('retry').onclick();await ready(v);assert.equal(v.requests.length,2);v.get('save-html').onclick();assert.deepEqual(Buffer.from(await v.state.blob.arrayBuffer()),original);pass(name+' refuses execution and retry recovers');}
const insecure=fixture([],false);await failed(insecure);assert.equal(insecure.requests.length,0);pass('Insecure context fails without a request');
const unsupported=fixture([],true,'#de',null);await failed(unsupported);assert.equal(unsupported.requests.length,0);pass('Missing decompressor fails without a request');
// Repeated retry may race; a late failure must not erase a newer verified result.
let release;const delayed=new Promise(r=>{release=r;});const race=fixture([()=>delayed,response(packed)]);await race.get('retry').onclick();await ready(race);release(response(corrupt));await new Promise(r=>setTimeout(r,30));assert.equal(race.get('launch').disabled,false);race.get('save-html').onclick();assert.deepEqual(Buffer.from(await race.state.blob.arrayBuffer()),original);pass('Late failed fetch cannot invalidate newer verified bytes');
console.log(JSON.stringify({status:'PASS',scope:'OWN_PROJECT_HOSTED_TRANSPORT_NOT_BROWSER',checks:checks.length,checkNames:checks,htmlSha256:sha(original),packSha256:sha(packed),launcherSha256:own.sha256}));
