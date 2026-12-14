import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {createRpc,pipeRpc,parseDevToolsPort,startupTransports} from './browser_transport.mjs';
test('Linux starts with private pipe; Windows and macOS retain WebSocket',()=>{
 assert.deepEqual(startupTransports('linux'),['pipe','websocket']);assert.deepEqual(startupTransports('win32'),['websocket']);assert.deepEqual(startupTransports('darwin'),['websocket']);
});
test('validate port-file and loopback stderr announcement independently',()=>{
 assert.equal(parseDevToolsPort('9222\n/devtools/browser/x',''),9222);
 assert.equal(parseDevToolsPort(null,'DevTools listening on ws://127.0.0.1:45678/devtools/browser/x'),45678);
 for(const text of ['0','65536','NaN','-1','123abc',''])assert.equal(parseDevToolsPort(text,'DevTools listening on ws://example.com:1234/devtools/browser/x'),null);
});
test('pipe framing survives split multibyte response and batched messages',async()=>{
 const input=new PassThrough(),output=new PassThrough(),events=[],sent=[];input.on('data',chunk=>sent.push(chunk.toString()));const rpc=pipeRpc(input,output,m=>events.push(m));
 const a=rpc.request('Runtime.evaluate',{expression:'1'},'session-a');const b=rpc.request('Browser.getVersion');
 assert.deepEqual(JSON.parse(sent[0].slice(0,-1)),{id:1,method:'Runtime.evaluate',params:{expression:'1'},sessionId:'session-a'});assert.equal(sent[1].at(-1),'\0');
 const raw=Buffer.from(JSON.stringify({id:1,sessionId:'session-a',result:{text:'\u0130'}})+'\0'+JSON.stringify({method:'Network.requestWillBeSent',sessionId:'session-a',params:{}})+'\0'+JSON.stringify({id:2,result:{product:'Chromium'}})+'\0');const split=raw.indexOf(Buffer.from('\u0130'))+1;output.write(raw.subarray(0,split));output.write(raw.subarray(split));
 assert.deepEqual(await a,{text:'\u0130'});assert.deepEqual(await b,{product:'Chromium'});assert.equal(events.length,1);rpc.close(Error('finished'));input.destroy();output.destroy();
});
test('protocol errors, disconnect, wrong session and timeout fail closed',async()=>{
 let rpc=createRpc(()=>{});let p=rpc.request('Page.enable');rpc.receive(JSON.stringify({id:1,error:{message:'CDP error'}}));await assert.rejects(p,/CDP error/);
 p=rpc.request('Page.enable',{},'s');rpc.receive(JSON.stringify({id:2,sessionId:'other',result:{}}));await assert.rejects(p,/session mismatch/);await assert.rejects(rpc.request('Browser.getVersion'),/session mismatch/);
 rpc=createRpc(()=>{});p=rpc.request('Page.enable');rpc.close(Error('disconnected'));await assert.rejects(p,/disconnected/);
 rpc=createRpc(()=>{});await assert.rejects(rpc.request('Page.enable',{},undefined,10),/CDP timeout/);rpc.close(Error('finished'));
});

import {downloadTracker,completedDownload,verifyReadableSelection} from './download_sync.mjs';
import {createHash} from 'node:crypto';
const begin=(guid,name)=>({method:'Page.downloadWillBegin',params:{guid,suggestedFilename:name}});
const progress=(guid,state,n)=>({method:'Page.downloadProgress',params:{guid,state,receivedBytes:n,totalBytes:n}});
test('download requires exact browser completion, not merely visible bytes',async()=>{
 const t=downloadTracker(),raw=Buffer.from('abc');let reads=0,waits=0;
 t.observe(begin('one','study'));t.observe(progress('one','inProgress',3));
 const result=await completedDownload(t,'study','original',{read:async()=>{reads++;return raw;},info:async()=>({isFile:()=>true,size:3,mtimeMs:10,ctimeMs:10}),delay:async()=>{assert.equal(reads,0);waits++;t.observe(progress('one','completed',3));}});
 assert.equal(waits,1);assert.equal(reads,1);assert.deepEqual(result.bytes,raw);assert.equal(result.receipt.state,'completed');t.finish();
});
test('download rejects cancellation, wrong name, and unknown progress',()=>{
 let t=downloadTracker();t.observe(begin('one','study'));assert.throws(()=>t.next('other'),/filename/);t.observe(progress('one','canceled',0));assert.throws(()=>t.next('study'),/canceled/);
 t=downloadTracker();t.observe(progress('unknown','completed',3));assert.throws(()=>t.next('study'),/Invalid download progress/);
});
test('download waits for stable final file size and metadata after completed event',async()=>{
 const t=downloadTracker(),raw=Buffer.from('abc');let calls=0,waits=0;
 t.observe(begin('one','study'));t.observe(progress('one','completed',3));
 const result=await completedDownload(t,'study','original',{read:async()=>raw,info:async()=>({isFile:()=>true,size:3,mtimeMs:++calls===1?0:1,ctimeMs:1}),delay:async()=>{waits++;}});
 assert.equal(waits,1);assert.deepEqual(result.bytes,raw);t.finish();
});
test('fresh actual file selection recovers only NotReadableError without replacing bytes',async()=>{
 const expected=Buffer.from('abc'),hash=createHash('sha256').update(expected).digest('hex'),selections=[];let probes=0;
 const opts={path:'actual',expected,read:async()=>expected,select:async path=>selections.push(path),probe:async()=>++probes===1?{ok:false,error:'NotReadableError'}:{ok:true,bytes:3,sha256:hash},delay:async()=>{}};
 const r=await verifyReadableSelection(opts);assert.deepEqual(selections,[null,'actual',null,'actual']);assert.equal(r.attempts.length,2);assert.equal(r.sha256,hash);
 await assert.rejects(verifyReadableSelection({...opts,probe:async()=>({ok:false,error:'NotReadableError'})}),/remains unreadable/);
 await assert.rejects(verifyReadableSelection({...opts,probe:async()=>({ok:true,bytes:3,sha256:'wrong'})}),/digest differs/);
 await assert.rejects(verifyReadableSelection({...opts,read:async()=>Buffer.from('abd')}),/changed before selection/);
 await assert.rejects(verifyReadableSelection({...opts,probe:async()=>({ok:false,error:'SecurityError'})}),/Unexpected browser selection failure/);
});
test('wrong completed byte count and unconsumed extra download cannot pass',async()=>{
 const t=downloadTracker();t.observe(begin('one','study'));t.observe(progress('one','completed',4));
 await assert.rejects(completedDownload(t,'study','actual',{timeout:25,read:async()=>Buffer.from('abc'),info:async()=>({isFile:()=>true,size:3,mtimeMs:1,ctimeMs:1}),delay:()=>new Promise(resolve=>setTimeout(resolve,30))}),/byte count differs/);
 assert.throws(()=>t.finish(),/Unverified browser download/);
});
