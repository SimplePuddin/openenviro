/** Production browser gate. No npm additions; uses a fresh local Chromium/Edge profile. */
import assert from 'node:assert/strict'
import {verifyWorkspace,PR35C_BROWSER_CHECK_COUNT} from './workspace_browser_checks.mjs'
import {verifyDesign, verifyChunkBudget} from './design_browser_checks.mjs'
import {verifyStudio, verifyStudioOffline} from './studio_browser_checks.mjs'
import {verifyAcademy, verifyAcademyOffline} from './academy_browser_checks.mjs'
import {verifyFocusedWorkspace,prepareFocusedOffline,verifyFocusedOffline} from './focused_browser_checks.mjs'
import {verifyGeometry,verifyGeometryOffline} from './geometry_browser_checks.mjs'
import {auditProduct} from './product_audit.mjs'
import {verifyProductAssets} from './product_assets.mjs'
import {verifyLauncher,verifyLauncherOffline} from './launcher_browser_checks.mjs'
import {verifySensitivityInputContract,verifySensitivity,verifySensitivityOffline} from './sensitivity_browser_checks.mjs'
import {verifyScenarioSharing,verifyScenarioSharingOffline} from './scenario_share_browser_checks.mjs'
import {verifyXlsxXml,verifyXlsxOffline} from './xlsx_browser_checks.mjs'
import {verifyGuidedProject,verifyGuidedProjectOffline,PR29B_BROWSER_CHECK_COUNT} from './guided_project_browser_checks.mjs'
import {verifyProductReliability,verifyProductReliabilityOffline} from './product_reliability_browser_checks.mjs'
import {verifyLandfillReplay,verifyLandfillReplayOffline} from './landfill_replay_browser_checks.mjs'
import {verifyPolicyComparison,verifyPolicyComparisonOffline} from './policy_comparison_browser_checks.mjs'
import {verifyPolicyReports,verifyPolicyReportsOffline} from './policy_reports_browser_checks.mjs'
import {verifyMunicipalReference,verifyMunicipalReferenceOffline} from './municipal_reference_browser_checks.mjs'
import {verifyMunicipalObserved,verifyMunicipalObservedOffline} from './municipal_observed_browser_checks.mjs'
import {verifyExpertDefaults} from './expert_defaults_browser_checks.mjs'
import {verifyCityForm,PR26_BROWSER_CHECK_COUNT} from './city_form_browser_checks.mjs'
import {verifyProjectWorkspace,verifyProjectWorkspaceOffline,PR06_BROWSER_CHECK_COUNT} from './project_workspace_browser_checks.mjs'
import {verifyEngineeringWorkspace,verifyEngineeringWorkspaceOffline,PR07_BROWSER_CHECK_COUNT} from './engineering_workspace_browser_checks.mjs'
import {verifyOperationsWorkspace,verifyOperationsWorkspaceOffline,PR08_BROWSER_CHECK_COUNT} from './operations_workspace_browser_checks.mjs'
import {verifyTransportWorkspace,verifyTransportWorkspaceOffline,PR09_BROWSER_CHECK_COUNT} from './transport_workspace_browser_checks.mjs'
import {verifyMaterialWorkspace,verifyMaterialWorkspaceOffline,PR10_BROWSER_CHECK_COUNT} from './material_workspace_browser_checks.mjs'
import {verifyWaterWorkspace,verifyWaterWorkspaceOffline,PR12_BROWSER_CHECK_COUNT} from './water_workspace_browser_checks.mjs'
import {verifyMrfWorkspace,verifyMrfWorkspaceOffline,PR13_BROWSER_CHECK_COUNT} from './mrf_workspace_browser_checks.mjs'
import {verifyAdWorkspace,verifyAdWorkspaceOffline,PR17_BROWSER_CHECK_COUNT} from './ad_workspace_browser_checks.mjs'
import {verifyWteWorkspace,verifyWteWorkspaceOffline,PR21_BROWSER_CHECK_COUNT} from './wte_workspace_browser_checks.mjs'
import {verifyThermalWorkspace,verifyThermalWorkspaceOffline,PR28B_BROWSER_CHECK_COUNT} from './thermal_workspace_browser_checks.mjs'
import {createHash} from 'node:crypto'
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {readFile, mkdtemp, rm} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join, resolve, extname, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
const dist = fileURLToPath(new URL('../apps/web/dist/',import.meta.url))
const shell = JSON.parse(await readFile(join(dist,'openenviro-shell.json'),'utf8'))
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.txt':'text/plain; charset=utf-8','.csv':'text/csv; charset=utf-8','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.ico':'image/x-icon','.woff2':'font/woff2'}
const delay = ms => new Promise(r=>setTimeout(r,ms))
import {workerData,isMainThread,parentPort} from 'node:worker_threads'
import {availableParallelism} from 'node:os'
import {selectBudget,launchBrowserWorkers,verifyCombined,makeLaneReceipt} from './development/browser_lane_contract.mjs'
// The caller may bound concurrency, never select a subset of checks.
const budget=isMainThread?selectBudget(process.env.OPENENVIRO_BROWSER_MAX_LANES,availableParallelism()):null
const lane=isMainThread?(budget===1?'serial':'core'):workerData
assert.ok(isMainThread||lane==='models'||lane==='plants','Unrecognized browser lane')
const runs=name=>lane==='serial'||lane===name
if(budget!==1&&process.env.OPENENVIRO_DESIGN_SCREENSHOTS)process.env.OPENENVIRO_DESIGN_SCREENSHOTS=join(process.env.OPENENVIRO_DESIGN_SCREENSHOTS,lane)
const records=[]
let publishing=isMainThread,passed=0
const pass=message=>{
  if(!publishing)return
  records.push(message)
  if(isMainThread){passed++;console.log('PASS:',message)}
}
let workers=null
async function until(fn,label,timeout=30000){
  const end=Date.now()+timeout; let last
  while(Date.now()<end){try{const v=await fn();if(v)return v}catch(e){last=e}await delay(24)}
  throw Error(`Timed out: ${label}${last?' ('+last.message+')':''}`)
}
const env=process.env
const candidates=[env.OPENENVIRO_BROWSER,
  ...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),
  '/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
const executable=candidates.find(p=>p&&existsSync(p))
if(!executable) throw Error('No local Chrome/Edge/Chromium found. Set OPENENVIRO_BROWSER to its executable path; no manual test bypass is used.')
assert.ok(/^[a-f0-9]{32}$/.test(shell.version),'Invalid shell version')
assert.ok(Array.isArray(shell.entries)&&shell.entries.length>4&&shell.entries.length<=600)
const expected = new Set()
for(const entry of shell.entries){
  assert.ok(/^(?:[A-Za-z0-9_@.-]+\/)*[A-Za-z0-9_@.-]+$/.test(entry.path)&&entry.path.split('/').every(p=>!p.startsWith('.')))
  assert.ok(!expected.has(entry.path),'Duplicate offline entry');expected.add(entry.path)
  const bytes=await readFile(join(dist,entry.path));assert.equal(bytes.length,entry.size);assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256)
}
for(const name of ['index.html','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','templates/population.csv','templates/population.xlsx']) assert.ok(expected.has(name),`Missing ${name}`)
assert.ok([...expected].some(p=>p.startsWith('assets/')&&/EngineeringAcademy.*\.js$/.test(p)), 'Academy lazy chunk not included')
const manifest=JSON.parse(await readFile(join(dist,'manifest.webmanifest'),'utf8'))
assert.equal(manifest.start_url,'./');assert.equal(manifest.scope,'./');assert.equal(manifest.display,'standalone')
assert.ok(shell.entries.some(e=>e.path==='license.txt'),'Missing public rights notice')
assert.equal((await readFile(join(dist,'license.txt'),'utf8')), (await readFile(new URL('../LICENSE',import.meta.url),'utf8')).replace(/\r\n/g,'\n'),'Public rights notice differs')
pass('All production shell hashes, templates, lazy Academy chunk, rights notice and manifest verified')
verifyChunkBudget(shell.entries, pass)
const profile=await mkdtemp(join(tmpdir(),'openenviro-browser-'))
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://127.0.0.1').pathname
    if(!path.startsWith('/openenviro/')){res.writeHead(404);res.end();return}
    const relative=decodeURIComponent(path.slice('/openenviro/'.length))||'index.html'
    if(!expected.has(relative)&&relative!=='sw.js'&&relative!=='openenviro-shell.json'){res.writeHead(404);res.end();return}
    const filename=resolve(dist,relative);assert.ok(filename.startsWith(resolve(dist)+sep))
    const data=await readFile(filename)
    res.writeHead(200,{'Content-Type':mime[extname(filename)]||'application/octet-stream','Cache-Control':'no-store','Content-Length':data.length});res.end(data)
  }catch{res.writeHead(404);res.end()}
})
let browser,cdp,academyProgress,log=[]
const exceptions=[]
class Client {
  constructor(socket){this.socket=socket;this.serial=0;this.pending=new Map();socket.addEventListener('message',event=>{
    const m=JSON.parse(String(event.data));if(m.id){const p=this.pending.get(m.id);if(p){clearTimeout(p.timer);this.pending.delete(m.id);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result)}}
    else if(m.method==='Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)
  });socket.addEventListener('close',()=>{for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('Browser connection closed'))}this.pending.clear()})}
  observeDownloadEvents(observe){const listener=event=>{const m=JSON.parse(String(event.data));if(m.method==='Page.downloadWillBegin'||m.method==='Page.downloadProgress')observe(m)};this.socket.addEventListener('message',listener);return ()=>this.socket.removeEventListener('message',listener)}
  send(method,params={},timeout=20000){return new Promise((resolve,reject)=>{const id=++this.serial;const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('Browser command timed out: '+method))},timeout);this.pending.set(id,{resolve,reject,timer});try{this.socket.send(JSON.stringify({id,method,params}))}catch(e){clearTimeout(timer);this.pending.delete(id);reject(e)}})}
  async eval(expression){const r=await this.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result?.value}
}
async function connect(url){const socket=new WebSocket(url);await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Browser socket did not open')),10000);socket.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);reject(Error('Browser socket error'))},{once:true})});return new Client(socket)}
try {
  if(isMainThread&&budget>1)workers=launchBrowserWorkers(new URL(import.meta.url),budget,shell.version)
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  const origin=`http://127.0.0.1:${server.address().port}`, url=origin+'/openenviro/'
  const flags=['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1',`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-gpu','--no-proxy-server','--disable-extensions','--disable-dev-shm-usage','about:blank']
  if(process.platform==='linux'&&process.getuid?.()===0)flags.unshift('--no-sandbox')
  browser=spawn(executable,flags,{stdio:['ignore','ignore','pipe'],windowsHide:true})
  let spawnError
  browser.on('error',e=>{spawnError=e});browser.stderr.on('data',d=>{log.push(String(d));if(log.length>20)log.shift()})
  const devPort=await until(async()=>{if(spawnError)throw spawnError;const text=await readFile(join(profile,'DevToolsActivePort'),'utf8');return Number(text.split(/\r?\n/)[0])||false},'Chromium DevTools startup',30000)
  const devtools=`http://127.0.0.1:${devPort}`
  const target=await until(async()=>(await (await fetch(devtools+'/json/list')).json()).find(t=>t.type==='page'&&t.webSocketDebuggerUrl),'page target')
  cdp=await connect(target.webSocketDebuggerUrl)
  await cdp.send('Page.enable');await cdp.send('Runtime.enable');await cdp.send('Network.enable')
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  const viewport=width=>cdp.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false})
  await viewport(1280)
  const nav=await cdp.send('Page.navigate',{url});if(nav.errorText)throw Error('Page navigation failed: '+nav.errorText)
  await until(()=>cdp.eval('!!document.querySelector("#oe-engineering-labs") && !!document.querySelector("#oe-language-select")'),'OpenEnviro main interface')
  assert.equal(await cdp.eval(`document.querySelector('footer a[href$="license.txt"]')?.getAttribute('href')`),'/openenviro/license.txt')
  pass('Production React app mounted with public rights notice link')
  await verifyProductAssets({cdp,dist,shell,pass})
  const decodedIcons=await cdp.eval(`(async()=>Promise.all([192,512].map(async size=>{const response=await fetch('/openenviro/icons/icon-'+size+'.png');if(!response.ok)throw Error('Missing install icon');const bitmap=await createImageBitmap(await response.blob());const dims=[bitmap.width,bitmap.height];bitmap.close();return dims})))()`)
  assert.deepEqual(decodedIcons,[[192,192],[512,512]])
  // Choose independent labs in a fresh test profile. Existing real profiles are never opened.
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('#city-scenario button')].find(b=>b.textContent.trim()==='Independent Labs');if(b)b.click();return true})()`)
  await until(()=>cdp.eval(`!!document.querySelector('.population-chart') && document.querySelector('.population-chart').getClientRects().length>0 && !!document.querySelector('#waste-rate') && document.querySelector('#waste-rate').type==='text'`),'independent labs and localized decimal input')
  await cdp.eval(`(()=>{document.querySelector('.oe-skip-link').focus();return true})()`)
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13})
  await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13})
  await until(()=>cdp.eval(`document.activeElement?.id==='oe-engineering-labs'`),'skip link keyboard navigation')
  pass('Keyboard activation of skip link reaches engineering labs')
  const language=async value=>{
    await cdp.eval(`(()=>{const s=document.querySelector('#oe-language-select');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
    await until(()=>cdp.eval(`document.documentElement.lang===${JSON.stringify(value)}`),'language '+value)
  }
  const setInput=async(id,value)=>cdp.eval(`(()=>{const e=document.getElementById(${JSON.stringify(id)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  await verifySensitivityInputContract({cdp,setInput,until,pass})
  await verifyCityForm({cdp,viewport,language,setInput,until,pass,delay})
  await verifyExpertDefaults({cdp,language,setInput,until,pass})
  await language('tr');await setInput('waste-rate','1,25')
  await until(()=>cdp.eval(`(()=>{const e=document.getElementById('waste-rate'),p=Number(document.getElementById('population').value),r=document.querySelector('#oe-waste-result h2');const expected=(p*1.25/1000).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2});return e.value==='1,25'&&e.getAttribute('aria-invalid')==='false'&&r.textContent.includes(expected)})()`),'Turkish decimal calculation')
  await setInput('waste-rate','1.234,5')
  await until(()=>cdp.eval(`document.querySelector('#waste-rate').getAttribute('aria-invalid')==='true'`),'ambiguous decimal rejection')
  await setInput('waste-rate','1,1');await language('de')
  await until(()=>cdp.eval(`document.querySelector('#waste-rate').value==='1,1'`),'German decimal display')
  await language('en');await until(()=>cdp.eval(`document.querySelector('#waste-rate').value==='1.1'`),'canonical English display')
  pass('EN/TR/DE locale switch, decimal calculation and ambiguous input rejection')
  if(runs('core')){
    publishing=true
    await verifyProjectWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    assert.equal(await cdp.eval(`document.querySelector('#city-scenario .lab-actions button[aria-pressed="true"]')?.textContent.trim()`),'Independent Labs')
  }
  if(runs('models')){
    publishing=true
    await verifyEngineeringWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyOperationsWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyTransportWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyMaterialWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    publishing=isMainThread
  }
  if(runs('core')){
    await verifyGuidedProject({cdp,viewport,language,setInput,until,pass,delay})
    await verifyProductReliability({cdp,viewport,language,setInput,until,pass,profile})
    await verifyLandfillReplay({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyPolicyComparison({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyPolicyReports({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyMunicipalReference({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyMunicipalObserved({cdp,viewport,language,until,pass,delay,profile})
    await auditProduct({cdp,viewport,language,until,pass,delay})
    await verifyWorkspace({cdp,viewport,language,setInput,until,pass,delay})
    await cdp.eval(`(()=>{const d=document.querySelector('.population-chart .oe-chart-data');d.open=true;return true})()`)
    await until(()=>cdp.eval(`!!document.querySelector('.population-chart .oe-chart-table tbody tr')`),'population data table')
    const table=await cdp.eval(`(()=>{const t=document.querySelector('.population-chart .oe-chart-table');return {rows:t.tBodies[0].rows.length,expected:Number(document.getElementById('endYear').value)-Number(document.getElementById('baseYear').value)+1,head:t.querySelectorAll('th[scope=col]').length,selected:!!t.querySelector('.oe-chart-selected th[scope=row]'),region:t.parentElement.getAttribute('role'),caption:!!t.caption,dashed:!!document.querySelector('.population-chart polyline[stroke-dasharray]')}})()`)
    assert.equal(table.rows,table.expected);assert.equal(table.head,3);assert.ok(table.selected&&table.caption&&table.dashed);assert.equal(table.region,'region')
    pass('Population table contains the complete schedule, row/column semantics and line patterns')
    await until(()=>cdp.eval(`document.querySelectorAll('#gas-lab .oe-chart-data').length===3`),'three gas/energy/climate data alternatives')
    await cdp.eval(`(()=>{for(const d of document.querySelectorAll('#gas-lab .oe-chart-data'))d.open=true;return true})()`)
    await until(()=>cdp.eval(`document.querySelectorAll('#gas-lab .oe-chart-table').length===3`),'gas chart tables render')
    const gas=await cdp.eval(`([...document.querySelectorAll('#gas-lab .oe-chart-table')].map(t=>({columns:t.querySelectorAll('th[scope=col]').length,rows:t.tBodies[0].rows.length,caption:!!t.caption,selected:!!t.querySelector('.oe-chart-selected')})))`)
    assert.ok(gas.every(t=>t.columns===4&&t.rows>0&&t.caption&&t.selected))
    pass('All three gas, electricity/heat and climate charts expose complete accessible data tables')
    await verifyDesign({cdp,viewport,language,until,pass,delay,profile})
    await verifyStudio({cdp,viewport,language,setInput,until,pass,delay,profile})
    academyProgress=await verifyAcademy({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyFocusedWorkspace({cdp,viewport,language,setInput,until,pass,delay})
    await verifyGeometry({cdp,viewport,language,setInput,until,pass,delay})
    await verifyLauncher({cdp,viewport,language,setInput,until,pass,delay})
    await verifySensitivity({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyScenarioSharing({cdp,viewport,language,until,pass,delay})
    await verifyXlsxXml({cdp,shell,pass})
    publishing=isMainThread
  }
  if(runs('plants')){
    publishing=true
    await verifyWaterWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyMrfWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyAdWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyWteWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    await verifyThermalWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile})
    publishing=isMainThread
  }
  const warnings=[]
  for(const width of [320,360,768,1280]){
    await viewport(width);await delay(150)
    const result=await cdp.eval(`(()=>{const width=document.documentElement.clientWidth;const regions=[...document.querySelectorAll('.oe-chart-scroll')].filter(e=>e.getClientRects().length).map(e=>({width:e.getBoundingClientRect().width,available:e.parentElement.clientWidth}));return {width,scroll:document.documentElement.scrollWidth,regions,offenders:[...document.querySelectorAll('main *')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().right>width+2&&!e.closest('.oe-chart-scroll,.allocation-table-wrapper,.oe-dash-table')).slice(0,8).map(e=>e.tagName+'.'+String(e.className).slice(0,70))}})()`)
    assert.ok(result.width<=width+2,`Invalid responsive viewport ${width}`)
    assert.ok(result.regions.every(r=>r.width<=r.available+2),`Chart scroll region escapes its container at ${width}px`)
    if(result.scroll>result.width+2)warnings.push(`${width}px page overflow: ${result.scroll-result.width}px; ${result.offenders.join(', ')}`)
  }
  pass('Chart scroll regions fit at 320, 360, 768 and 1280 px')
  for(const warning of warnings) console.warn('ACCESSIBILITY AUDIT WARNING:',warning)
  assert.equal(warnings.length,0,`${lane} responsive audit warnings`)
  await until(()=>cdp.eval(`!!navigator.serviceWorker.controller && document.querySelector('#oe-offline-status')?.dataset.state==='ready'`),'service worker installed and controlling page',60000)
  const cached=await cdp.eval(`(async()=>{const key='openenviro-shell-v1:'+location.origin+'/openenviro/:'+${JSON.stringify(shell.version)};const c=await caches.open(key);return (await c.keys()).map(r=>new URL(r.url).pathname.replace('/openenviro/','')).sort()})()`)
  assert.deepEqual(cached,[...expected].sort());pass('All versioned build assets are actually cached by the service worker')
  await language('de')
  await cdp.eval(`(()=>{const s=document.querySelector('#oe-theme-select');s.value='light';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
  await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme==='light'`),'saved light theme')
  await prepareFocusedOffline({cdp,until})
  await cdp.eval(`window.__oeAuditReloadMarker=1;true`)
  try { await cdp.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0}) }
  catch { await cdp.send('Network.emulateNetworkConditionsByRule',{offline:true,matchedNetworkConditions:[{urlPattern:'',latency:0,downloadThroughput:0,uploadThroughput:0}]});await cdp.send('Network.overrideNetworkState',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0}) }
  await cdp.send('Page.reload',{ignoreCache:false})
  await until(()=>cdp.eval(`!window.__oeAuditReloadMarker && !navigator.onLine && !!navigator.serviceWorker.controller && !!document.querySelector('#oe-engineering-labs') && document.documentElement.lang==='de' && document.documentElement.dataset.oeTheme==='light'`),'offline reload with saved language and theme',45000)
  await until(()=>cdp.eval(`!!document.querySelector('#engineering-academy.oe-academy') || !!document.querySelector('#engineering-academy .oe-academy') || !!document.querySelector('.oe-academy')`),'offline lazy Academy')
  const downloaded=await cdp.eval(`(async()=>{const paths=['templates/population.csv','templates/population.xlsx','license.txt'];const out=[];for(const path of paths){const r=await fetch(new URL(path,location.href));out.push([path,r.ok,(await r.arrayBuffer()).byteLength])}return out})()`)
  for(const [path,ok,size] of downloaded){assert.ok(ok);assert.equal(size,shell.entries.find(e=>e.path===path).size)}
  assert.equal(await cdp.eval(`(async()=>await (await fetch('/openenviro/license.txt')).text())()`),(await readFile(new URL('../LICENSE',import.meta.url),'utf8')).replace(/\r\n/g,'\n'))
  pass('Offline reload, saved language and theme, lazy Academy, templates and rights notice access')
  if(runs('core')){
    publishing=true
    await verifyStudioOffline({cdp,until,pass})
    await verifyAcademyOffline({cdp,until,pass,expected:academyProgress})
    await verifyFocusedOffline({cdp,until,pass})
    await verifyGeometryOffline({cdp,until,pass})
    await verifyLauncherOffline({cdp,until,pass})
    await verifySensitivityOffline({cdp,until,pass})
    await verifyScenarioSharingOffline({cdp,until,pass})
    await verifyXlsxOffline({cdp,shell,pass})
    await verifyGuidedProjectOffline({cdp,viewport,language,until,pass})
    await verifyProductReliabilityOffline({cdp,until,pass,profile})
    await verifyLandfillReplayOffline({cdp,viewport,language,until,pass,profile})
    await verifyPolicyComparisonOffline({cdp,viewport,language,until,pass,profile})
    await verifyPolicyReportsOffline({cdp,viewport,language,until,pass,profile})
    await verifyMunicipalReferenceOffline({cdp,until,pass,profile})
    await verifyMunicipalObservedOffline({cdp,until,pass,profile})
    await verifyProjectWorkspaceOffline({cdp,viewport,language,until,pass,profile})
  }
  if(runs('models')){
    publishing=true
    if(lane==='models'){
      await language('en');await viewport(1280)
      await cdp.eval(`document.querySelector('[data-oe-view="all"]').click();true`)
      await until(()=>cdp.eval(`document.querySelector('.oe-workspace').dataset.oeViewMode==='all'`),'all laboratories available offline')
    }
    await verifyEngineeringWorkspaceOffline({cdp,viewport,language,until,pass,profile})
    await verifyOperationsWorkspaceOffline({cdp,viewport,language,until,pass,profile})
    await verifyTransportWorkspaceOffline({cdp,viewport,language,until,pass,profile})
    await verifyMaterialWorkspaceOffline({cdp,viewport,language,until,pass,profile})
    publishing=isMainThread
  }
  if(runs('plants')){
    publishing=true
    await verifyWaterWorkspaceOffline({cdp,viewport,language,until,pass,profile})
    await verifyMrfWorkspaceOffline({cdp,viewport,language,until,pass,profile})
    await verifyAdWorkspaceOffline({cdp,viewport,language,until,pass,profile})
    await verifyWteWorkspaceOffline({cdp,viewport,language,until,pass,profile})
    await verifyThermalWorkspaceOffline({cdp,viewport,language,until,pass,profile})
    publishing=isMainThread
  }
  assert.equal(exceptions.length,0,exceptions.join('\n'))
  if(!isMainThread){
    parentPort.postMessage(makeLaneReceipt(lane,records,shell.version,warnings.length,exceptions.length))
  }else{
    const own=makeLaneReceipt(lane,[...records,'No uncaught browser runtime exception'],shell.version,warnings.length,exceptions.length)
    const receipts=[own]
    if(workers){
      const completed=await workers
      for(const result of completed){
        if(result.status==='rejected')throw result.reason
        receipts.push(result.value)
        for(const name of result.value.records)pass(name)
      }
    }
    pass('No uncaught browser runtime exception')
    assert.equal(passed,126+PR06_BROWSER_CHECK_COUNT+PR07_BROWSER_CHECK_COUNT+PR08_BROWSER_CHECK_COUNT+PR09_BROWSER_CHECK_COUNT+PR10_BROWSER_CHECK_COUNT+PR12_BROWSER_CHECK_COUNT+PR13_BROWSER_CHECK_COUNT+PR17_BROWSER_CHECK_COUNT+PR21_BROWSER_CHECK_COUNT+PR26_BROWSER_CHECK_COUNT+6+PR28B_BROWSER_CHECK_COUNT+PR29B_BROWSER_CHECK_COUNT+PR35C_BROWSER_CHECK_COUNT,'All 247 accepted browser checks and the additive OE-110 discovery check must run')
    const summary=verifyCombined(receipts,budget,shell.version,records,process.uptime())
    console.log('BROWSER LANE RECEIPT: '+JSON.stringify(summary))
    console.log(`OPENENVIRO BROWSER GATE PASS: ${passed} checks; ${warnings.length} responsive audit warning(s).`)
  }
} catch(error) {
  console.error(lane,error.stack)
  console.error('OPENENVIRO BROWSER GATE FAILED:',error.message)
  if(cdp){try{console.error('Page:',await cdp.eval(`location.href + ' :: ' + document.body?.innerText.slice(0,400)`))}catch{}}
  if(exceptions.length) console.error('Browser exceptions:',exceptions.slice(0,5))
  if(log.length) console.error('Browser diagnostics:',log.slice(-3).join('').slice(-2000))
  process.exitCode=1
} finally {
  if(cdp){try{await cdp.send('Browser.close',{},3000)}catch{}try{cdp.socket.close()}catch{}}
  if(browser&&!browser.killed)browser.kill()
  server.closeAllConnections?.();await new Promise(r=>server.close(r))
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:250}).catch(()=>undefined)
  if(workers)await workers
}
