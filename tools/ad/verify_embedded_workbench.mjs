/** Execute actual generated import-map modules without a browser or network.
 * This is an embedded-engine check, NOT real DOM/browser acceptance. */
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createContext,SourceTextModule,runInContext} from 'node:vm';import {webcrypto,createHash} from 'node:crypto';
const [filename]=process.argv.slice(2);if(!filename)throw Error('Usage: node --experimental-vm-modules verify_embedded_workbench.mjs FILE');
const html=await readFile(filename,'utf8');assert.ok(Buffer.byteLength(html)<2*1024*1024);const map=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
const examples=JSON.parse(html.match(/const examples=([^\n]+);\n/)[1]);
const context=createContext({TextEncoder,TextDecoder,crypto:webcrypto,Uint8Array,ArrayBuffer,DataView});const modules=new Map();
for(const [key,uri] of Object.entries(map)){assert.match(key,/^oe\/[A-Za-z][A-Za-z0-9]*$/);assert.match(uri,/^data:text\/javascript;base64,[A-Za-z0-9+/=]+$/);modules.set(key,new SourceTextModule(Buffer.from(uri.split(',')[1],'base64').toString('utf8'),{context,identifier:key}));}
const root=modules.get('oe/workbench');assert.ok(root);await root.link(async spec=>{assert.ok(modules.has(spec),'Unmapped dependency '+spec);return modules.get(spec);});await root.evaluate();context.createWorkbench=root.namespace.createWorkbench;
const report=await runInContext(`(async()=>{const cases=JSON.parse(${JSON.stringify(JSON.stringify(examples))}),w=createWorkbench();w.loadExample(cases.manual);const a=w.calculate();const archive=await w.archive();w.loadExample(cases.linked);const b=w.calculate();await w.inspect(archive);w.applyPreview();const c=w.calculate();return {manual:a.result.ad.result.gas.methaneNm3PerDay,linked:b.result.ad.result.gas.methaneNm3PerDay,roundtrip:c.result.ad.result.gas.methaneNm3PerDay,archiveBytes:archive.length};})()`,context,{timeout:15000});
for(const [key,expected] of [['manual',336.21],['linked',100.863],['roundtrip',336.21]])assert.ok(Math.abs(report[key]-expected)<1e-7,key);
console.log(JSON.stringify({status:'PASS',scope:'EMBEDDED_ENGINE_NOT_BROWSER',modules:modules.size,sha256:createHash('sha256').update(html).digest('hex'),...report}));
