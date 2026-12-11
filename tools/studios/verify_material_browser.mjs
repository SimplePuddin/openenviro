/** Real offline browser acceptance of the material routing studio. */
import assert from 'node:assert/strict';
import {previewRouting} from './material-routing.mjs';
import {launchStudioBrowser} from './browser_transport.mjs';
import {existsSync} from 'node:fs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const [labArg,outArg]=process.argv.slice(2);if(!labArg||!outArg)throw Error('Usage: node tools/studios/verify_material_browser.mjs HTML NEW_EVIDENCE_DIR');
const lab=resolve(labArg),out=resolve(outArg);await mkdir(out,{recursive:false});
const env=process.env,candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'];
const executable=candidates.find(p=>p&&existsSync(p));if(!executable)throw Error('No Chromium/Chrome/Edge found');
const downloads=join(out,'downloads');await mkdir(downloads);
const delay=ms=>new Promise(r=>setTimeout(r,ms));async function until(fn,label,timeout=20000){const end=Date.now()+timeout;let last;while(Date.now()<end){try{const value=await fn();if(value)return value;}catch(e){last=e;}await delay(100);}throw Error('Timeout '+label+(last?' '+last.message:''));}
const checks=[],exceptions=[],external=[],layout=[];let browser;
const pass=message=>{checks.push(message);console.log('MATERIAL ROUTING BROWSER PASS:',message);};
try{
 browser=await launchStudioBrowser(executable,out,m=>{if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);else if(m.method==='Network.requestWillBeSent'&&/^https?:/i.test(m.params.request.url))external.push(m.params.request.url);});
 const send=browser.send;
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result?.value;};
 const click=async id=>evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
 const input=async(id,value)=>evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true;})()`);
 const data=()=>evaluate('JSON.parse(document.getElementById("full").textContent)');
 const viewport=width=>send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
 const screenshot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name),Buffer.from(r.data,'base64'));};
 const choose=async (id,filename)=>{const root=(await send('DOM.getDocument')).root.nodeId;const nodeId=(await send('DOM.querySelector',{nodeId:root,selector:'#'+id})).nodeId;await send('DOM.setFileInputFiles',{nodeId,files:[filename]});};
 await send('Page.enable');await send('Runtime.enable');await send('DOM.enable');await send('Network.enable');await send('Network.setBlockedURLs',{urls:['http://*','https://*']});await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});await viewport(1280);
 const nav=await send('Page.navigate',{url:pathToFileURL(lab).href});assert.ok(!nav.errorText,nav.errorText);await until(()=>evaluate('document.documentElement.dataset.ready==="true"'),'offline initialization');pass('Offline studio loaded');
 assert.ok(await evaluate('document.getElementById("calculate").disabled&&document.getElementById("downloadPlan").disabled&&document.getElementById("editor").hidden'));pass('Empty start; no implicit example or output');
 const settled=()=>until(()=>evaluate('!document.getElementById("example").disabled'),'operation complete');
 const result=async()=>{await until(()=>evaluate('!document.getElementById("result").hidden'),'result');await settled();return data();};
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`);
 const calculate=async()=>{await click('calculate');return result();};
 const ready=()=>evaluate('!document.getElementById("calculate").disabled');
 const hidden=()=>evaluate('document.getElementById("result").hidden&&document.getElementById("downloadPlan").disabled&&document.getElementById("downloadReport").disabled');
 const loadExample=async()=>{await click('example');await settled();assert.ok(await ready());assert.ok(await hidden());};
 const fixture=resolve('data/material/material-analytic.openenviro'),other=resolve('data/material/material-teaching.openenviro');
 const archive=await readFile(fixture);
 await loadExample();pass('Synthetic example is explicit and requires calculation');
 let r=await calculate();near(r.closure.allocated.wetMass,100);near(r.closure.allocated.waterMass,32);near(r.closure.allocated.dryMass,68);near(r.closure.unresolvedWetMass,10);assert.deepEqual(r.destinations.map(d=>d.vector.wetMass),[65,25,10]);near(r.destinations[0].vector.elementMasses.C,18.9);assert.equal(r.application,'NOT_APPLIED');pass('Independent conserved-vector oracle');await screenshot('material-routing-desktop.png');
 await input('share-0-0','74');assert.ok(await hidden());assert.equal(await ready(),false);await input('share-0-0','75,0');assert.ok(await ready());r=await calculate();near(r.closure.allocated.wetMass,100);pass('Edited share invalidates result; decimal comma restores valid plan');
 await input('share-0-2','');assert.ok(await hidden());assert.equal(await ready(),false);await input('share-0-2','0');assert.ok(await ready());await calculate();pass('Missing is not zero; explicit zero accepted');
 await click('downloadPlan');await click('downloadReport');
 async function downloaded(name){const p=join(downloads,name);return until(async()=>{if(!existsSync(p))return false;try{const bytes=await readFile(p);JSON.parse(bytes.toString('utf8'));return bytes;}catch{return false;}},'download '+name);}
 const plan=await downloaded('openenviro-material-routing.plan.json'),downloadedReport=JSON.parse((await downloaded('openenviro-material-routing.report.json')).toString('utf8'));const replay=await previewRouting(archive,plan);assert.deepEqual(JSON.parse(JSON.stringify(replay)),downloadedReport);assert.equal(downloadedReport.planSha256,createHash('sha256').update(plan).digest('hex'));pass('Actual plan and report downloads independently replayed');
 await choose('archive',fixture);await settled();assert.ok(await evaluate('!document.getElementById("editor").hidden&&document.getElementById("dest-kind-0").value===""&&document.getElementById("share-0-0").value===""'));assert.ok(await hidden());assert.equal(await ready(),false);pass('Actual V5 archive imports to blank explicit plan');
 await click('add');await input('dest-id-0','inlet');await input('dest-kind-0','FACILITY_INLET');await input('dest-id-1','inlet');await input('dest-kind-1','DISPOSAL');for(let i=0;i<2;i++){await input('share-'+i+'-0','60');await input('share-'+i+'-1','40');}assert.equal(await ready(),false);await input('dest-id-1','landfill');assert.ok(await ready());r=await calculate();near(r.destinations[0].vector.wetMass,60);near(r.destinations[1].vector.wetMass,40);pass('Manual destination and share editor rejects duplicate ID');
 await click('remove-1');assert.ok(await hidden());assert.equal(await ready(),false);for(let i=0;i<2;i++)await input('share-'+i+'-0','100');await input('dest-kind-0','UNRESOLVED');r=await calculate();near(r.closure.unresolvedWetMass,100);pass('Removing destination requires reallocation; unresolved remains explicit');
 await choose('planFile',join(downloads,'openenviro-material-routing.plan.json'));await settled();assert.ok(await hidden());assert.ok(await ready());r=await calculate();near(r.closure.unresolvedWetMass,10);pass('Actual plan import is verified and reviewed before calculation');
 await choose('archive',other);await settled();assert.ok(await hidden());await choose('planFile',join(downloads,'openenviro-material-routing.plan.json'));await settled();assert.ok(await hidden());assert.equal(await ready(),false);assert.ok(await evaluate('document.getElementById("planStatus").textContent.includes("Stale")'));pass('Stale plan rejected on a different archive');
 const damaged=new Uint8Array(archive);damaged[100]^=1;const bad=join(out,'tampered.openenviro');await writeFile(bad,damaged);await loadExample();await calculate();await choose('archive',bad);await settled();assert.ok(await hidden());assert.equal(await ready(),false);assert.ok(await evaluate('document.getElementById("editor").hidden'));pass('Corrupt archive invalidates all prior results');
 await loadExample();await calculate();
 for(const language of ['en','de','tr']){
  await input('lang',language);assert.equal(await evaluate('document.documentElement.lang'),language);
  for(const width of [320,768,1280]){
   await viewport(width);await until(()=>evaluate(`innerWidth===${width}`),`viewport ${language}/${width}`);
   // Measure the usable layout viewport, not the scrollbar-inclusive innerWidth.
   const metrics=await evaluate(`(()=>{const root=document.documentElement,controls=[...document.querySelectorAll('button,select,input')].filter(e=>e.getClientRects().length),elements=[...document.querySelectorAll('main, header, section, h1, h2, label, button, select, input, .row, .metric, .flow-list, dt, dd, summary, p, pre')].filter(e=>e.getClientRects().length);return {language:root.lang,innerWidth,clientWidth:root.clientWidth,scrollWidth:root.scrollWidth,visibleControls:controls.length,minTouchHeight:Math.min(...controls.map(e=>e.getBoundingClientRect().height)),overflow:elements.map(e=>({tag:e.tagName,id:e.id,className:e.className,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,clientWidth:e.clientWidth,scrollWidth:e.scrollWidth})).filter(e=>e.left<0||e.right>root.clientWidth+0.5||e.scrollWidth>e.clientWidth+1).slice(0,30)};})()`);
   layout.push({width,...metrics});const context=JSON.stringify(layout.at(-1));console.log('MATERIAL ROUTING LAYOUT:',context);
   if(metrics.scrollWidth>metrics.clientWidth||metrics.visibleControls<1||metrics.minTouchHeight<44){try{await screenshot(`layout-failure-${language}-${width}.png`);}catch(error){console.error("Layout failure screenshot unavailable:",String(error));}}
   assert.equal(metrics.language,language,context);assert.equal(metrics.innerWidth,width,context);assert.ok(metrics.clientWidth>0&&metrics.scrollWidth<=metrics.clientWidth,context);assert.ok(metrics.visibleControls>0&&metrics.minTouchHeight>=44,context);
  }
 }
 await viewport(320);await until(()=>evaluate('innerWidth===320'),'dark mobile viewport');await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});await screenshot('material-routing-mobile-dark.png');pass('Three languages, three viewports and touch targets');
 assert.equal(exceptions.length,0,JSON.stringify(exceptions));assert.equal(external.length,0,JSON.stringify(external));pass('No runtime exceptions or HTTP requests');
 const version=await send('Browser.getVersion');const report={status:'PASS',scope:'MATERIAL_ROUTING_STANDALONE_FILE_OFFLINE',checks:checks.length,checkNames:checks,browser:version.product,transport:browser.transport,startupAttempts:browser.attempts.map(({transport,status})=>({transport,status})),externalRequests:0,uncaughtExceptions:0,layout,labSha256:createHash('sha256').update(await readFile(lab)).digest('hex')};await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
 }catch(error){await writeFile(join(out,'failure.json'),JSON.stringify({status:'FAIL',scope:'MATERIAL_ROUTING_STANDALONE_FILE_OFFLINE',checks,layout,externalRequests:external.length,uncaughtExceptions:exceptions.length,message:String(error.message)},null,2)+'\n');throw error;}finally{await browser?.close();}
