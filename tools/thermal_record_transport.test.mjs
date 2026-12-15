import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {downloadThermalRecord,openThermalRecord} from './thermal_record_transport.mjs'
const hash=b=>createHash('sha256').update(b).digest('hex')
const fixture=async(t)=>{const root=await mkdtemp(join(tmpdir(),'oe-thermal-transport-'));t.after(()=>rm(root,{recursive:true,force:true}));const bytes=Buffer.from('{"synthetic":true}');const path=join(root,'record.json');await writeFile(path,bytes);return {root,path,bytes}}
function cdpFixture({bytes,initial,probes=[]}){
 const selections=[];let state={...initial},clicks=0,probeCount=0
 const cdp={async send(method,params){if(method==='DOM.getDocument')return {root:{nodeId:1}};if(method==='DOM.querySelector')return {nodeId:2};if(method==='DOM.setFileInputFiles'){selections.push(params.files);state.selected=params.files.length;return {}};assert.equal(method,'DOM.enable');return {}},async eval(expression){if(expression.includes('arrayBuffer()'))return probes[probeCount++]??{ok:true,bytes:bytes.length,sha256:hash(bytes)};return {...state}}}
 return {cdp,selections,get clicks(){return clicks},click(next){clicks++;state={...state,...next}}}
}
const until=async(fn,label)=>{const v=await fn();if(!v)throw Error('Timed out: '+label);return v}
const blank={busy:'false',error:null,value:'',result:null,selected:0},ready={...blank,value:'12.01',result:'READY'}
test('actual download helper subscribes before export and accepts only completion for original bytes',async t=>{
 const {root,bytes}=await fixture(t);let observer,removed=false,folder
 const cdp={observeDownloadEvents(fn){observer=fn;return ()=>{removed=true}},async send(method,p){assert.equal(method,'Page.setDownloadBehavior');assert.ok(observer);folder=p.downloadPath}}
 const result=await downloadThermalRecord({cdp,profile:root,dir:'thermal-online',clickExport:async()=>{assert.ok(observer);observer({method:'Page.downloadWillBegin',params:{guid:'thermal-1',suggestedFilename:'openenviro-thermal-record.json'}});await writeFile(join(folder,'openenviro-thermal-record.json'),bytes);observer({method:'Page.downloadProgress',params:{guid:'thermal-1',state:'completed',receivedBytes:bytes.length,totalBytes:bytes.length}})}})
 assert.ok(removed);assert.deepEqual(result.bytes,bytes);assert.equal(result.receipt.sha256,hash(bytes))
})
test('valid open still calls actual open adapter once after transient unreadable selection',async t=>{
 const record=await fixture(t),x=cdpFixture({bytes:record.bytes,initial:blank,probes:[{ok:false,error:'NotReadableError',message:'transient'}]})
 const r=await openThermalRecord({cdp:x.cdp,until,record,clickOpen:()=>x.click({value:'12.01'})})
 assert.equal(x.clicks,1);assert.deepEqual(x.selections,[[],[record.path],[],[record.path]]);assert.equal(r.selection.sha256,hash(record.bytes));assert.equal(r.selection.attempts.length,2)
})
test('successful byte selection cannot hide actual application error or retry open',async t=>{
 const record=await fixture(t),x=cdpFixture({bytes:record.bytes,initial:blank})
 await assert.rejects(openThermalRecord({cdp:x.cdp,until,record,clickOpen:()=>x.click({error:'The requested file could not be read'})}),/The requested file could not be read/);assert.equal(x.clicks,1)
})
test('corrupt record must be rejected for the actual replay mismatch, not an unreadable file',async t=>{
 const record=await fixture(t),expectedError='Replay numerical mismatch: /mass/inputKgPerDay'
 const a=cdpFixture({bytes:record.bytes,initial:ready});const r=await openThermalRecord({cdp:a.cdp,until,record,expectedError,clickOpen:()=>a.click({error:expectedError})});assert.equal(r.state.result,'READY')
 const b=cdpFixture({bytes:record.bytes,initial:ready});await assert.rejects(openThermalRecord({cdp:b.cdp,until,record,expectedError,clickOpen:()=>b.click({error:'NotReadableError'})}),/Actual thermal application error differs/)
})
test('changed bytes or browser hash mismatch block actual open action',async t=>{
 const record=await fixture(t),a=cdpFixture({bytes:record.bytes,initial:blank,probes:[{ok:true,bytes:record.bytes.length,sha256:'0'.repeat(64)}]});await assert.rejects(openThermalRecord({cdp:a.cdp,until,record,clickOpen:()=>a.click({value:'12.01'})}),/digest differs/);assert.equal(a.clicks,0)
 const b=cdpFixture({bytes:record.bytes,initial:blank});await writeFile(record.path,Buffer.from('modified'));await assert.rejects(openThermalRecord({cdp:b.cdp,until,record,clickOpen:()=>b.click({value:'12.01'})}),/changed before selection/);assert.equal(b.clicks,0)
})
