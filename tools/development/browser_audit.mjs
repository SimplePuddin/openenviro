/** Reproducible scripted usability observations, not real participants or LLM reviews. */
import assert from 'node:assert/strict'
import {readFile, writeFile, mkdir, mkdtemp, rm} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {join,resolve,extname} from 'node:path'
import {tmpdir} from 'node:os'
import {parseArgs} from 'node:util'
import {inspectControls, summarize, assessWaste, auditStatus} from './ux_contract.mjs'
import {verifyLiveStudio} from '../workspace/live_studio_browser.mjs'
const {values}=parseArgs({options:{dist:{type:'string'},out:{type:'string'},tree:{type:'string'}}})
assert.ok(values.dist&&values.out&&/^[0-9a-f]{64}$/.test(values.tree||''),'dist, out, exact source tree required')
const dist=resolve(values.dist),out=resolve(values.out)
assert.ok(out!==dist&&!out.startsWith(dist+'/')&&!out.startsWith(dist+'\\'),'Evidence must be outside dist')
const shell=JSON.parse(await readFile(join(dist,'openenviro-shell.json'),'utf8'))
assert.match(shell.version,/^[a-f0-9]{32}$/)
const assets=new Map()
for(const row of shell.entries){assert.match(row.path,/^(?:[A-Za-z0-9_@.-]+\/)*[A-Za-z0-9_@.-]+$/);assert.ok(!row.path.split('/').some(x=>x.startsWith('.'))&&!assets.has(row.path));const b=await readFile(join(dist,row.path));assert.equal(b.length,row.size);assert.equal(createHash('sha256').update(b).digest('hex'),row.sha256);assets.set(row.path,b)}
for(const name of ['sw.js','openenviro-shell.json']) assets.set(name,await readFile(join(dist,name)))
assert.ok(assets.has('index.html'))
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.csv':'text/csv','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
const env=process.env
const executable=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p=>p&&existsSync(p))
assert.ok(executable,'No supported Chromium browser found')
await mkdir(out,{recursive:false})
const profile=await mkdtemp(join(tmpdir(),'oe-ux-'))
const server=createServer((req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname;assert.ok(p.startsWith('/openenviro/'));const name=decodeURIComponent(p.slice('/openenviro/'.length))||'index.html';const data=assets.get(name);assert.ok(data);res.writeHead(200,{'Content-Type':types[extname(name)]||'application/octet-stream','Cache-Control':'no-store','Content-Length':data.length});res.end(data)}catch{res.writeHead(404);res.end()}})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function until(fn,label,timeout=20000){const end=Date.now()+timeout;let last;while(Date.now()<end){try{const v=await fn();if(v)return v}catch(e){last=e}await sleep(100)}throw Error(`Timeout: ${label}${last?': '+last.message:''}`)}
let browser,socket,origin,seq=0,externalRequests=0;const pending=new Map(),exceptions=[],observations=[],steps=[],taskResults=[],images=[]
function send(method,params={}){return new Promise((yes,no)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);no(Error('CDP timeout: '+method))},20000);pending.set(id,{yes,no,timer});socket.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});assert.ok(!r.exceptionDetails,r.exceptionDetails?.text);return r.result?.value}
async function screenshot(name){const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});const b=Buffer.from(r.data,'base64');await writeFile(join(out,name+'.png'),b,{flag:'wx'});images.push({name:name+'.png',sha256:createHash('sha256').update(b).digest('hex')})}
async function viewport(width,height=900){await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(150)}
async function click(selector,desc){const text=await until(()=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||!e.getClientRects().length||e.disabled)return null;e.scrollIntoView({block:'center',behavior:'instant'});const label=(e.innerText||e.getAttribute('aria-label')||e.id||e.tagName).slice(0,100);e.click();return label||'control'})()`),desc);steps.push({action:'scripted-dom-click',target:desc,label:text});await sleep(180)}
async function fill(selector,value,desc){await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||!e.getClientRects().length||e.disabled)throw Error('Input unavailable');e.scrollIntoView({block:'center',behavior:'instant'});e.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);await until(()=>evaluate(`document.querySelector(${JSON.stringify(selector)})?.value===${JSON.stringify(value)}`),desc+' value');steps.push({action:'scripted-input-event',target:desc,value});}
async function observe(id,language,scope='body'){const raw=await evaluate(`(${inspectControls.toString()})(${JSON.stringify(scope)})`);const result={id,language,...summarize(raw)};observations.push(result);await screenshot(id);return result}
try{
 await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});origin=`http://127.0.0.1:${server.address().port}`
 const flags=['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1',`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-gpu','--disable-extensions','--no-proxy-server','--disable-dev-shm-usage','about:blank'];if(process.platform==='linux'&&process.getuid?.()===0)flags.unshift('--no-sandbox')
 browser=spawn(executable,flags,{stdio:'ignore',windowsHide:true});let launchError;browser.on('error',e=>{launchError=e})
 const port=await until(async()=>{if(launchError)throw launchError;return Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0])||false},'browser launch')
 const target=await until(async()=>(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x=>x.type==='page'&&x.webSocketDebuggerUrl),'browser target')
 socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((yes,no)=>{const t=setTimeout(()=>no(Error('socket timeout')),10000);socket.addEventListener('open',()=>{clearTimeout(t);yes()},{once:true});socket.addEventListener('error',()=>{clearTimeout(t);no(Error('socket error'))},{once:true})})
 socket.addEventListener('message',e=>{const m=JSON.parse(String(e.data));if(m.id){const p=pending.get(m.id);if(!p)return;clearTimeout(p.timer);pending.delete(m.id);m.error?p.no(Error(m.error.message)):p.yes(m.result)}else if(m.method==='Runtime.exceptionThrown')exceptions.push('Runtime.exceptionThrown');else if(m.method==='Fetch.requestPaused'){const p=m.params;const local=p.request.url.startsWith(origin+'/');if(!local)externalRequests++;send(local?'Fetch.continueRequest':'Fetch.failRequest',local?{requestId:p.requestId}:{requestId:p.requestId,errorReason:'BlockedByClient'}).catch(()=>{})}})
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'http*',requestStage:'Request'}]});await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await viewport(1280)
 const nav=await send('Page.navigate',{url:origin+'/openenviro/'});assert.ok(!nav.errorText,'Browser navigation failed: '+nav.errorText);await until(()=>evaluate('!!document.querySelector("#oe-workspace-title")&&!!document.querySelector("#oe-language-select")'),'application mount');await until(()=>evaluate('document.documentElement.lang==="en"'),'fresh English locale');await sleep(200)
 await observe('initial-desktop','en');await click('[data-oe-view="focused"]','Focused pages');await click('[data-oe-nav="scenario"]','City scenario');await until(()=>evaluate('document.querySelector("#city-scenario").getClientRects().length>0'),'scenario visible');await observe('scenario-desktop','en','#city-scenario')
 await click('#city-scenario .lab-actions button:first-child','Independent labs');await until(()=>evaluate('document.querySelector("#city-scenario .lab-actions button:first-child").getAttribute("aria-pressed")==="true"'),'Independent mode')
 await until(()=>evaluate('document.querySelector("[data-oe-nav=waste]").hash==="#waste-lab"'),'independent navigation');await click('[data-oe-nav="waste"]','Waste lab');await until(()=>evaluate('document.querySelector("#waste-rate")?.getClientRects().length>0'),'waste calculator visible')
 await fill('#population','500000','Population');await fill('#waste-rate','1.2','Waste rate');
 const daily=await until(()=>evaluate('document.querySelector("#oe-waste-result h2")?.textContent.trim()==="600.00 t/day"&&document.querySelector("#oe-waste-result h2").textContent'),'daily waste')
 taskResults.push({id:'waste-en',...assessWaste(daily,'en'),actual:daily});await observe('waste-desktop','en','#waste-lab')
 await evaluate(`(()=>{const s=document.querySelector('#oe-language-select');s.value='tr';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);steps.push({action:'select-language',target:'Turkish',value:'tr'});await until(()=>evaluate('document.documentElement.lang==="tr"'),'Turkish language')
 await fill('#waste-rate','1,25','Localized waste rate');const tr=await until(()=>evaluate('document.querySelector("#oe-waste-result h2")?.textContent.trim()==="625,00 t/day"&&document.querySelector("#oe-waste-result h2").textContent'),'Turkish decimal');taskResults.push({id:'waste-tr',...assessWaste(tr,'tr'),actual:tr});
 await fill('#waste-rate','1.234,5','Ambiguous decimal');const rejected=await until(()=>evaluate('document.querySelector("#waste-rate")?.getAttribute("aria-invalid")==="true"'),'invalid decimal indication');taskResults.push({id:'reject-ambiguous',status:rejected?'PASS':'FAIL',expected:'aria-invalid true'});await screenshot('waste-invalid-tr');await fill('#waste-rate','1,25','Corrected decimal')
 await viewport(390,844);await evaluate('document.querySelector("#waste-lab").scrollIntoView({block:"start",behavior:"instant"})');await observe('waste-mobile-tr','tr','#waste-lab')
 await viewport(320,720);await evaluate('document.querySelector("#waste-lab").scrollIntoView({block:"start",behavior:"instant"})');await observe('waste-narrow-tr','tr','#waste-lab')
 await verifyLiveStudio({evaluate,send,viewport,click,fill,until,sleep,out,tree:values.tree,shell,origin})
 const report={schemaVersion:1,scope:'SCRIPTED_BROWSER_OBSERVATIONS',sourceTree:values.tree,shell:shell.version,provider:'deterministic-cdp',humanParticipants:0,llmExecutions:0,status:auditStatus(taskResults,exceptions,externalRequests),observations,taskResults,steps,images,externalRequests,uncaughtExceptions:exceptions.length,limitations:['Scripted selector-assisted tasks; not human usability or independent AI-agent research.','Visible label, unit and source signals are heuristics, not full accessibility or provenance validation.','Timing and number of actions are not human completion time or success-rate estimates.']}
 await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log('UX audit',report.status,observations.map(o=>`${o.id}:${o.counts.controls}/${o.counts.numeric} numeric`).join(', '));assert.equal(report.status,'PASS')
}catch(e){await writeFile(join(out,'failure.json'),JSON.stringify({scope:'SCRIPTED_BROWSER_OBSERVATIONS',status:'FAIL',message:String(e.message).slice(0,400),steps,taskResults,observations,externalRequests,uncaughtExceptions:exceptions.length},null,2)+'\n',{flag:'wx'});throw e}
finally{if(socket){socket.close();for(const p of pending.values()){clearTimeout(p.timer);p.no(Error('closed'))}pending.clear()}if(browser){browser.kill();await Promise.race([new Promise(r=>browser.once('exit',r)),sleep(2000)])}server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{})}
