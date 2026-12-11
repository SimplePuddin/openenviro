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
