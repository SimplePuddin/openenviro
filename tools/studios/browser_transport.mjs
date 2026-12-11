/** Isolated Chromium CDP startup. Linux does not depend on DevToolsActivePort. */
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const MAX_MESSAGE=64*1024*1024;
export function createRpc(write,onEvent=()=>{}){
 let sequence=0,closed=null;const pending=new Map();
 const close=reason=>{if(closed)return;closed=reason instanceof Error?reason:Error(String(reason));for(const item of pending.values()){clearTimeout(item.timer);item.reject(closed);}pending.clear();};
 const receive=text=>{if(closed)return;try{const m=JSON.parse(text);if(m.id!==undefined){const item=pending.get(m.id);if(!item)return;if((m.sessionId??null)!==(item.sessionId??null))throw Error('CDP response session mismatch');pending.delete(m.id);clearTimeout(item.timer);m.error?item.reject(Error(m.error.message)):item.resolve(m.result);}else onEvent(m);}catch(e){close(e);}};
 const request=(method,params={},sessionId,timeout=20000)=>new Promise((resolve,reject)=>{
  if(closed){reject(closed);return;}
  const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},timeout);
  pending.set(id,{resolve,reject,timer,sessionId});
  try{write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));}catch(e){close(e);}
 });
 return {receive,request,close};
}
export function pipeRpc(input,output,onEvent){
 const rpc=createRpc(text=>input.write(text+'\0',e=>{if(e)rpc.close(e);}),onEvent);
 let partial='';output.setEncoding('utf8');
 output.on('data',chunk=>{partial+=chunk;if(partial.length>MAX_MESSAGE){rpc.close(Error('Oversized CDP pipe frame'));return;}let end;while((end=partial.indexOf('\0'))!==-1){const frame=partial.slice(0,end);partial=partial.slice(end+1);if(frame)rpc.receive(frame);}});
 for(const stream of [input,output]){stream.on('error',e=>rpc.close(e));stream.on('close',()=>rpc.close(Error('CDP pipe closed')));}
 return rpc;
}
export function parseDevToolsPort(fileText,stderr){
 const raw=String(fileText??'').split(/\r?\n/,1)[0];
 const match=/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\/devtools\/browser\//.exec(stderr??'');
 for(const value of [raw,match?.[1]]){if(/^\d+$/.test(value??'')){const port=Number(value);if(Number.isInteger(port)&&port>0&&port<=65535)return port;}}
 return null;
}
export function startupTransports(platform){return platform==='linux'?['pipe','websocket']:['websocket'];}
async function waitFor(fn,label,health,timeout=45000){const end=Date.now()+timeout;let last;while(Date.now()<end){health();try{const value=await fn();if(value)return value;}catch(e){last=e;}await delay(100);}health();throw Error('Timeout '+label+(last?' '+last.message:''));}
function websocketRpc(socket,onEvent){const rpc=createRpc(text=>socket.send(text),onEvent);socket.addEventListener('message',event=>rpc.receive(String(event.data)));socket.addEventListener('close',()=>rpc.close(Error('CDP WebSocket closed')));socket.addEventListener('error',()=>rpc.close(Error('CDP WebSocket error')));return rpc;}

export async function launchStudioBrowser(executable,out,onEvent){
 const attempts=[];
 for(const transport of startupTransports(process.platform)){
  const profile=await mkdtemp(join(tmpdir(),'oe-city-thermal-browser-'));
  let child,rpc,socket,sessionId,stderr='',spawnError,exited=false,exitCode=null,signal=null,closed=false;
  const diagnostic=()=>({transport,exitCode,signal,spawnError:spawnError?.message??null,stderr});
  const health=()=>{if(spawnError)throw spawnError;if(exited)throw Error('Chromium exited before CDP handshake: '+String(exitCode)+' '+String(signal??''));};
  const close=async()=>{if(closed)return;closed=true;rpc?.close(Error('Studio browser closed'));if(socket){try{socket.close();}catch{}}if(child&&!exited){const done=new Promise(resolve=>child.once('exit',resolve));child.kill();await Promise.race([done,delay(3000)]);if(!exited){child.kill('SIGKILL');await Promise.race([done,delay(2000)]);}}for(const stream of child?.stdio??[]){stream?.destroy?.();}await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});};
  try{
   const flags=['--headless=new',...(transport==='pipe'?['--remote-debugging-pipe']:['--remote-debugging-port=0','--remote-debugging-address=127.0.0.1']),`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-gpu','--no-proxy-server','--disable-extensions','--disable-dev-shm-usage','about:blank'];
   // Preserve the existing root-only Linux behavior; never disable the sandbox for a normal user.
   if(process.platform==='linux'&&process.getuid?.()===0)flags.unshift('--no-sandbox');
   child=spawn(executable,flags,{stdio:transport==='pipe'?['ignore','ignore','pipe','pipe','pipe']:['ignore','ignore','pipe'],windowsHide:true});
   child.on('error',error=>{spawnError=error;rpc?.close(error);});child.on('exit',(code,sig)=>{exited=true;exitCode=code;signal=sig;rpc?.close(Error('Chromium exited: '+String(code)+' '+String(sig??'')));});child.stderr.on('data',chunk=>{stderr=(stderr+String(chunk)).slice(-40000);});
   if(transport==='pipe'){
    rpc=pipeRpc(child.stdio[3],child.stdio[4],m=>{if(sessionId&&m.sessionId===sessionId)onEvent(m);});
    await rpc.request('Browser.getVersion',{},undefined,45000);health();
    const {targetId}=await rpc.request('Target.createTarget',{url:'about:blank'});
    ({sessionId}=await rpc.request('Target.attachToTarget',{targetId,flatten:true}));if(typeof sessionId!=='string'||!sessionId)throw Error('Missing CDP page session');
   }else{
    const port=await waitFor(async()=>parseDevToolsPort(await readFile(join(profile,'DevToolsActivePort'),'utf8').catch(()=>null),stderr),'Chromium DevTools startup',health);
    const target=await waitFor(async()=>{const response=await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(2000)});if(!response.ok)throw Error('DevTools target HTTP '+response.status);return (await response.json()).find(x=>x.type==='page'&&x.webSocketDebuggerUrl);},'Chromium page target',health);
    const url=new URL(target.webSocketDebuggerUrl);if(url.protocol!=='ws:'||url.hostname!=='127.0.0.1'||Number(url.port)!==port)throw Error('Nonlocal DevTools target');
    socket=new WebSocket(url);await new Promise((ok,fail)=>{const timer=setTimeout(()=>fail(Error('WebSocket startup timeout')),10000);socket.addEventListener('open',()=>{clearTimeout(timer);ok();},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);fail(Error('WebSocket startup error'));},{once:true});socket.addEventListener('close',()=>{clearTimeout(timer);fail(Error('WebSocket closed during startup'));},{once:true});});
    rpc=websocketRpc(socket,onEvent);await rpc.request('Browser.getVersion');health();
   }
   attempts.push({transport,status:'CONNECTED'});console.log('CITY THERMAL BROWSER CONNECTED:',transport);
   return {transport,attempts,send:(method,params={})=>rpc.request(method,params,method.startsWith('Browser.')?undefined:sessionId),close:async()=>{await close();await writeFile(join(out,'browser-stderr.log'),stderr);await writeFile(join(out,'browser-startup.json'),JSON.stringify({attempts,final:diagnostic()},null,2)+'\n');}};
  }catch(error){await close();attempts.push({...diagnostic(),status:'FAILED',message:String(error.message)});console.error('CITY THERMAL BROWSER STARTUP FAILED:',transport,String(error.message));await writeFile(join(out,'browser-startup.json'),JSON.stringify({attempts},null,2)+'\n');await writeFile(join(out,'browser-stderr.log'),attempts.map(a=>a.stderr??'').join('\n--- attempt ---\n'));}
 }
 throw Error('Chromium CDP startup failed; see browser-startup.json and browser-stderr.log: '+attempts.map(a=>a.transport+': '+a.message).join('; '));
}
