/** Real catalog navigation, downloadable bytes and hosted studio startup. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join,resolve} from 'node:path';
import {launchStudioBrowser} from './browser_transport.mjs';
const [stagedArg,outArg,...rest]=process.argv.slice(2);
assert.ok(stagedArg&&outArg&&!rest.length,'Usage: node tools/studios/verify_catalog.mjs STAGED_PAGES NEW_EVIDENCE_DIR');
const staged=resolve(stagedArg),out=resolve(outArg);
assert.ok(out!==staged&&!out.startsWith(staged+'/')&&!out.startsWith(staged+'\\'),'Evidence must be outside staged Pages');
await mkdir(out);const downloads=join(out,'downloads');await mkdir(downloads);
const names=['studios/index.html','studios/city-thermal.html','studios/material-routing.html','studios/manifest.json','license.txt'];
const files=new Map(await Promise.all(names.map(async name=>[name,await readFile(join(staged,name))])));
const manifest=JSON.parse(files.get('studios/manifest.json').toString('utf8'));
const sha=raw=>createHash('sha256').update(raw).digest('hex');
assert.equal(manifest.catalog.sha256,sha(files.get('studios/index.html')));
assert.deepEqual(manifest.studios.map(s=>s.id),['city-thermal','material-routing']);
for(const item of manifest.studios){assert.equal(item.path,item.id+'.html');const raw=files.get('studios/'+item.path);assert.equal(item.sha256,sha(raw));assert.equal(item.bytes,raw.length);assert.equal(item.automaticCache,false);assert.equal(item.offlineUse,'EXPLICIT_HTML_DOWNLOAD');assert.deepEqual(item.languages,['en','tr','de']);}
const shell=JSON.parse(await readFile(join(staged,'openenviro-shell.json'),'utf8'));
assert.ok(shell.entries.every(e=>!e.path.startsWith('studios/')),'Annex must not enter core cache');
const env=process.env,executable=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p=>p&&existsSync(p));
assert.ok(executable,'No supported Chromium browser found');
const requests=[],exceptions=[],external=[],interceptErrors=[],layout=[],checks=[];let browser,origin;
const server=createServer((req,res)=>{const path=new URL(req.url,'http://localhost').pathname;let name=path.startsWith('/openenviro/')?path.slice('/openenviro/'.length):'';if(name==='studios/')name='studios/index.html';const raw=files.get(name);if(req.method!=='GET'||!raw){res.writeHead(404);res.end();return;}requests.push(name);res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.json')?'application/json':'text/plain; charset=utf-8','Content-Length':raw.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(raw);});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,timeout=20000){const end=Date.now()+timeout;let last;while(Date.now()<end){try{const value=await fn();if(value)return value;}catch(e){last=e;}await delay(100);}throw Error('Timeout '+label+(last?' '+last.message:''));}
const pass=name=>{checks.push(name);console.log('CATALOG BROWSER PASS:',name);};
try{
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});origin=`http://127.0.0.1:${server.address().port}`;
 browser=await launchStudioBrowser(executable,out,m=>{if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.text);if(m.method==='Fetch.requestPaused'){const p=m.params;const local=p.request.url.startsWith(origin+'/');if(!local)external.push(p.request.url);browser.send(local?'Fetch.continueRequest':'Fetch.failRequest',local?{requestId:p.requestId}:{requestId:p.requestId,errorReason:'BlockedByClient'}).catch(e=>interceptErrors.push(String(e.message)));}});
 const send=browser.send;
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result?.value;};
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'http*',requestStage:'Request'}]});await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
 const viewport=width=>send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
 const screenshot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name),Buffer.from(r.data,'base64'));};
 await viewport(1280);
 let nav=await send('Page.navigate',{url:origin+'/openenviro/studios/'});assert.ok(!nav.errorText,nav.errorText);
 await until(()=>evaluate('document.readyState==="complete"&&document.title==="Optional engineering studios | OpenEnviro"'),'catalog loaded');
 const links=await evaluate(`(()=>({languages:[...document.querySelectorAll('section[lang]')].map(e=>e.lang),download:[...document.querySelectorAll('a[download]')].map(a=>({href:a.href,name:a.download})),open:[...document.querySelectorAll('.actions a:not([download])')].map(a=>a.href),back:document.querySelector('a[href="../"]').href,manifest:document.querySelector('a[href="manifest.json"]').href}))()`);
 assert.deepEqual(links.languages,['en','tr','de']);
 const catalogUrl=origin+'/openenviro/studios/';
 const expectedLinks=[{href:catalogUrl+'city-thermal.html',name:'OpenEnviro_City_Thermal_Studio.html'},{href:catalogUrl+'material-routing.html',name:'OpenEnviro_Material_Routing_Studio.html'}];
 assert.deepEqual(links.download,Array.from({length:3},()=>expectedLinks).flat());assert.deepEqual(links.open,Array.from({length:3},()=>expectedLinks.map(l=>l.href)).flat());assert.equal(links.back,origin+'/openenviro/');assert.equal(links.manifest,catalogUrl+'manifest.json');assert.deepEqual(requests,['studios/index.html']);pass('Catalog discovers both studios in all three languages without fetching HTML');
 for(const width of [320,768,1280]){await viewport(width);await until(()=>evaluate(`innerWidth===${width}`),'viewport');const row=await evaluate(`(()=>({width:innerWidth,clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,minHeight:Math.min(...[...document.querySelectorAll('nav a,.actions a')].map(e=>e.getBoundingClientRect().height))}))()`);layout.push(row);console.log('CATALOG LAYOUT:',JSON.stringify(row));assert.ok(row.clientWidth>0&&row.scrollWidth<=row.clientWidth&&row.minHeight>=44,JSON.stringify(row));}
 await screenshot('catalog-desktop.png');await viewport(320);await until(()=>evaluate('innerWidth===320'),'mobile');await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});await screenshot('catalog-mobile-dark.png');pass('Three responsive widths and 44 px primary controls');
 await evaluate('document.querySelector("a[download]").click()');const actual=await until(async()=>{try{const raw=await readFile(join(downloads,'OpenEnviro_City_Thermal_Studio.html'));return raw.length===files.get('studios/city-thermal.html').length&&raw;}catch{return false;}},'HTML download');assert.deepEqual(actual,files.get('studios/city-thermal.html'));pass('Actual downloaded HTML equals accepted Studio bytes');
 await evaluate('document.querySelector(\'a[href="city-thermal.html"]:not([download])\').click()');await until(()=>evaluate('location.pathname.endsWith("/studios/city-thermal.html")&&document.documentElement.dataset.ready==="true"'),'hosted Studio startup');assert.ok(await evaluate('isSecureContext&&document.getElementById("calculate").disabled&&document.getElementById("resultPanel").hidden'));pass('Online link opens the same Studio in an empty read-only state');
 nav=await send('Page.navigate',{url:catalogUrl});assert.ok(!nav.errorText,nav.errorText);await until(()=>evaluate('document.readyState==="complete"&&document.title==="Optional engineering studios | OpenEnviro"'),'catalog return');
 await evaluate(`document.querySelector('a[href="material-routing.html"][download]').click()`);const material=await until(async()=>{try{const raw=await readFile(join(downloads,'OpenEnviro_Material_Routing_Studio.html'));return raw.length===files.get('studios/material-routing.html').length&&raw;}catch{return false;}},'Material HTML download');assert.deepEqual(material,files.get('studios/material-routing.html'));pass('Actual downloaded material routing HTML equals accepted bytes');
 await evaluate(`document.querySelector('a[href="material-routing.html"]:not([download])').click()`);await until(()=>evaluate('location.pathname.endsWith("/studios/material-routing.html")&&document.documentElement.dataset.ready==="true"'),'hosted material Studio startup');assert.ok(await evaluate('isSecureContext&&document.getElementById("calculate").disabled&&document.getElementById("downloadPlan").disabled&&document.getElementById("editor").hidden&&!!document.getElementById("studyOpen")'));pass('Material online link opens the same Studio in an empty read-only state');
 assert.equal(exceptions.length,0,JSON.stringify(exceptions));assert.equal(external.length,0,JSON.stringify(external));assert.equal(interceptErrors.length,0,JSON.stringify(interceptErrors));for(const item of manifest.studios)assert.ok(requests.filter(n=>n==='studios/'+item.path).length>=2);pass('No external HTTP requests or uncaught exceptions');
 const report={status:'PASS',scope:'HOSTED_CATALOG_LOCAL_HTTP_BROWSER',sourceCommit:manifest.sourceCommit,checks:checks.length,checkNames:checks,catalogSha256:manifest.catalog.sha256,studioSha256:manifest.studios[0].sha256,downloadSha256:sha(actual),materialStudioSha256:manifest.studios[1].sha256,materialDownloadSha256:sha(material),layout,externalRequests:0,uncaughtExceptions:0,transport:browser.transport};await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}catch(e){await writeFile(join(out,'failure.json'),JSON.stringify({status:'FAIL',scope:'HOSTED_CATALOG_LOCAL_HTTP_BROWSER',checks,layout,requests,externalRequests:external.length,uncaughtExceptions:exceptions.length,message:String(e.message)},null,2)+'\n');throw e;}finally{await browser?.close();server.closeAllConnections();await new Promise(ok=>server.close(ok));}
