/** Run the exact embedded import-map graph without a DOM; this is not a browser pass. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createContext,SourceTextModule,runInContext} from 'node:vm';
import {webcrypto,createHash} from 'node:crypto';
const [filename]=process.argv.slice(2);assert.ok(filename);const html=await readFile(filename,'utf8');assert.ok(Buffer.byteLength(html)<=1024*1024);const map=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
const examples=JSON.parse(html.match(/const examples=([^\n]+);\n/)[1]);assert.ok(examples.license.includes('MIT License'));
const context=createContext({TextEncoder,TextDecoder,crypto:webcrypto});const modules=new Map();
for(const [key,uri] of Object.entries(map)){assert.match(key,/^oe\/[A-Za-z][A-Za-z0-9]*$/);assert.match(uri,/^data:text\/javascript;base64,[A-Za-z0-9+/=]+$/);modules.set(key,new SourceTextModule(Buffer.from(uri.split(',')[1],'base64').toString('utf8'),{context,identifier:key}));}
const root=modules.get('oe/workbench');assert.ok(root);await root.link(async spec=>{assert.ok(modules.has(spec),'Unmapped dependency '+spec);return modules.get(spec);});await root.evaluate();context.studio=root.namespace;context.archiveNumbers=[...Buffer.from(examples.archive,'base64')];context.planJson=JSON.stringify(examples.plan);
const data=await runInContext(`(async()=>{const s=studio,a=Uint8Array.from(archiveNumbers),p=JSON.parse(planJson),i=await s.inspectRouting(a);const e=s.editorPlan(i,p.destinations,[['75','25','0'],['50','25','25']]);const bytes=s.encodePlan(e);const r=await s.previewRouting(a,bytes);let refused=false;try{s.editorPlan(i,p.destinations,[['75','25',''],['50','25','25']]);}catch{refused=true;}return JSON.stringify({r,refused});})()`,context,{timeout:20000});
const {r,refused}=JSON.parse(data);assert.ok(refused);assert.equal(r.application,'NOT_APPLIED');assert.equal(r.closure.allocated.wetMass,100);assert.equal(r.closure.allocated.waterMass,32);assert.equal(r.closure.allocated.dryMass,68);assert.equal(r.closure.unresolvedWetMass,10);assert.deepEqual(r.destinations.map(d=>d.vector.wetMass),[65,25,10]);assert.ok(Math.abs(r.destinations[0].vector.elementMasses.C-18.9)<1e-9);
console.log(JSON.stringify({status:'PASS',scope:'MATERIAL_ROUTING_EMBEDDED_ENGINE_NOT_BROWSER',modules:modules.size,bytes:Buffer.byteLength(html),sha256:createHash('sha256').update(html).digest('hex'),wet:100,water:32,dry:68,unresolved:10,refused}));
