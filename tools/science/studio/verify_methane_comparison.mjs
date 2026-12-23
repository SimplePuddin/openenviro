// Real scientific host, real exports, no external traffic.
import {verifyReadableSelection} from '../../studios/download_sync.mjs'
import {studioDownloads} from './studio_downloads.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {launchStudioBrowser} from './studio_startup.mjs';
const [py,outArg,fixtureArg,...rest]=process.argv.slice(2);assert.ok(py&&outArg&&fixtureArg&&!rest.length,'Usage: verify_methane_comparison PYTHON NEW_EVIDENCE_DIR TRACE');
const out=resolve(outArg),fixture=resolve(fixtureArg);await mkdir(out);
const env=process.env,candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];const executable=candidates.find(p=>p&&existsSync(p));assert.ok(executable,'No Chromium/Chrome/Edge found');
const pause=ms=>new Promise(r=>setTimeout(r,ms));async function until(fn,label,timeout=18000){const stop=Date.now()+timeout;let last;while(Date.now()<stop){try{const r=await fn();if(r)return r;}catch(e){last=e;}await pause(100);}throw Error('Timeout '+label+(last?' '+last.message:''));}
const hash=x=>createHash('sha256').update(x).digest('hex'),checks=[],layout=[],exceptions=[],external=[],shots={};let browser,host,local,stdout='',stderr='';const pass=x=>{checks.push(x);console.log('METHANE COMPARISON PASS:',x);};
const transfers=await studioDownloads(out,downloadPath=>
  browser.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath}));
const {downloads,capture}=transfers;
try{
 host=spawn(py,['-B','tools/science/studio/workspace.py','--no-browser'],{stdio:['ignore','pipe','pipe'],windowsHide:true});let hostError,hostExit=false;host.on('error',e=>hostError=e);host.on('exit',()=>hostExit=true);host.stdout.on('data',x=>stdout=(stdout+x).slice(-4000));host.stderr.on('data',x=>stderr=(stderr+x).slice(-4000));
 const url=await until(()=>{if(hostError||hostExit)throw Error('Local scientific host failed: '+stderr);return stdout.match(/http:\/\/127\.0\.0\.1:\d+\/#[-_A-Za-z0-9]{43}/)?.[0];},'local host',15000);local=new URL(url).origin;
 browser=await launchStudioBrowser(executable,out,m=>{transfers.observe(m);if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(m.method==='Network.requestWillBeSent'&&/^https?:/i.test(m.params.request.url)&&new URL(m.params.request.url).origin!==local)external.push(new URL(m.params.request.url).origin);});const send=browser.send;
 const evaljs=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result?.value;};
 const click=id=>evaljs("document.getElementById("+JSON.stringify(id)+").click()")
 const input=(id,v)=>evaljs(`(()=>{const e=document.getElementById(${JSON.stringify(id)});if(!e||e.disabled)throw Error('Disabled or missing');for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;e.value=${JSON.stringify(v)};e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true;})()`);
 const viewport=async w=>{await send('Emulation.setDeviceMetricsOverride',{width:w,height:900,deviceScaleFactor:1,mobile:false});await until(()=>evaljs(`innerWidth===${w}`),'viewport',5000);};
 const screenshot=async name=>{const x=await send('Page.captureScreenshot',{format:'png'}),raw=Buffer.from(x.data,'base64');await writeFile(join(out,name),raw);shots[name]=hash(raw);};
 const ready=()=>until(()=>evaljs('document.documentElement.dataset.ready==="true"'),'UI initialization',15000);
 const selections=[],selector='#mg-file'
 async function restore(path,label){const bytes=await readFile(path)
    // Only the detached probe may retry a transient Windows metadata change.
    // The editor gets the original path once, with the same browser-read bytes.
    const obj=await send('Runtime.evaluate',{expression:"Object.assign(document.createElement('input'),{type:'file'})"})
    const objectId=obj.result.objectId
    assert.ok(objectId&&!obj.exceptionDetails)
    try{
      const receipt=await verifyReadableSelection({path,expected:bytes,
        select:file=>send('DOM.setFileInputFiles',{objectId,files:file?[file]:[]}),
        probe:async()=>{
          const reply=await send('Runtime.callFunctionOn',{objectId,awaitPromise:true,returnByValue:true,
            functionDeclaration:async function(){
              try{
                const b=await this.files[0].arrayBuffer()
                const sha=await crypto.subtle.digest('SHA-256',b)
                const sha256=Array.from(new Uint8Array(sha),n=>n.toString(16).padStart(2,'0')).join('')
                return {ok:true,bytes:b.byteLength,sha256}
              }catch(error){return {ok:false,error:error.name}}
            }.toString()})
          assert.ok(!reply.exceptionDetails)
          return reply.result.value
        },
      })
      selections.push({label,...receipt})
    }finally{await send('Runtime.releaseObject',{objectId})}
    const {root}=await send('DOM.getDocument')
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector})
    assert.ok(nodeId)
    assert.deepEqual(await readFile(path),bytes)
    await send('DOM.setFileInputFiles',{nodeId,files:[path]})
  }
 await send('Page.enable');await send('Runtime.enable');await send('DOM.enable');await send('Network.enable');await viewport(1280);const nav=await send('Page.navigate',{url});assert.ok(!nav.errorText,nav.errorText);await ready();
 const field=(id,v)=>input('mg-'+id,v)
 const state=()=>evaljs('({ready:!!document.getElementById("mg-json"),message:document.getElementById("mg-message").textContent, rows:document.querySelectorAll("#mg-annual tbody tr").length, busy:document.getElementById("mg-run").disabled})')
 async function calculate(rows){
   await click('mg-run')
   const s=await until(async()=>{const result=await state();return !result.busy&&result.message&&result},'comparison')
   assert.equal(s.rows,rows,JSON.stringify({s,exceptions,stderr}))
   assert.equal(s.ready,rows>0)
   return s.message
 }
 async function exported(name){
   const doc=JSON.parse((await capture(()=>click('mg-json'),'openenviro-methane-comparison.json',name+'.json')).toString())
   assert.equal(doc.projectWritten,false)
   assert.equal(doc.reference,'OPEN_REFERENCE_DISCREPANCY')
   assert.equal(doc.externalAcceptance,'NOT_ASSERTED')
   for(const row of doc.years)assert.equal(row.delta,row.worksheet-row.legacy)
   return doc
 }
 assert.ok((await state()).busy)
 await evaljs('document.getElementById("mg-title").focus()')
 for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,text:type==='keyDown'?String.fromCharCode(13):'',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
 assert.ok(await evaljs('document.getElementById("methane-review").open'))
 await field('mode','example')
 await calculate(82)
 const example=await exported('example')
 assert.deepEqual(example.rows.map(x=>x.published),[25860000,1662000,27520000])
 assert.ok(example.rows.every(x=>x.worksheetMatch&&!x.legacyMatch))
 assert.ok(Math.abs(example.rows.at(-1).legacy-27381301.64559)<0.0001)
 assert.ok(Math.abs(example.rows.at(-1).worksheet-27518550.99125)<0.0001)
 pass('keyboard-epaguidetwo-both-runs')
 for(const language of ['en','de','tr']){
   await input('lang',language)
   for(const width of [320,768,1280]){
     await viewport(width)
     await evaljs('document.getElementById("mg-body").scrollIntoView({block:"start",behavior:"instant"});new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
     const item=await evaljs('({language:document.documentElement.lang,width:innerWidth,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1,rows:document.querySelectorAll("#mg-annual tbody tr").length,controls:[...document.querySelectorAll("#mg-body button")].filter(e=>e.getClientRects().length).length})')
     assert.deepEqual(item,{language,width,overflow:false,rows:82,controls:3})
     layout.push(item)
     if(language==='tr'&&width===1280)await screenshot('example-tr.png')
   }
 }
 pass('three-languages-nine-layouts')
 await field('mode','published')
 assert.equal((await state()).ready,false)
 await calculate(44)
 const published=await exported('published')
 assert.equal(published.benchmark.worksheetMatches,43)
 assert.equal(published.benchmark.individualMassRobust,40)
 assert.equal(published.benchmark.legacyMatches,0)
 assert.ok(published.years.slice(1).every(y=>y.worksheetInside&&!y.legacyInside))
 const csv=(await capture(()=>click('mg-csv'),'openenviro-methane-annual.csv','published.csv')).toString().trim().split(/\r?\n/)
 assert.equal(csv.length,45)
 assert.deepEqual(csv.slice(1),published.years.map(y=>[y.year,y.accepted,y.legacy,y.worksheet,y.delta,y.published,y.rounding].join(',')))
 await screenshot('published-tr.png')
 pass('forty-three-nonzero-and-csv')
 await field('mode','custom')
 for(const [name,val] of Object.entries({start:'2020',end:'2022',masses:'100,5\n0',k:'0,05',l0:'170',source:'Trial <em>2020</em>'}))await field(name,val)
 await calculate(3)
 assert.ok(!await evaljs('document.querySelector("#mg-results em")!==null'))
 const custom=await exported('custom')
 assert.equal(custom.years[0].worksheet,0)
 assert.ok(Math.abs(custom.years[1].worksheet/custom.years[1].legacy-Math.exp(.005))<1e-12)
 await field('k','')
 assert.equal((await state()).ready,false)
 await calculate(0)
 assert.equal(await evaljs('document.activeElement.id'),'mg-k')
 await field('k','0,05')
 await evaljs('document.getElementById("mg-run").click();document.getElementById("mg-source").dispatchEvent(new Event("input",{bubbles:true}))')
 await pause(200)
 assert.equal((await state()).ready,false)
 pass('decimal-comma-edit-late-response')
 await field('mode','trace')
 await restore(fixture,'city')
 await calculate(JSON.parse(await readFile(fixture,"utf8")).intake.length)
 const trace=await exported('trace')
 assert.equal(trace.trace.sha256,hash(await readFile(fixture)))
 assert.equal(trace.trace.numericReplay,'PASS')
 const changed=join(out,'changed.json')
 const doc=JSON.parse(await readFile(fixture,'utf8'))
 doc.fingerprint='sha256:'+'0'.repeat(64)
 await writeFile(changed,JSON.stringify(doc))
 await restore(changed,'changed')
 assert.match(await calculate(0),/doğrulanamadı/)
 pass('verified-city-trace-refuses-altered')
 assert.deepEqual(exceptions,[])
 assert.deepEqual(external,[])
 const receipt={schemaVersion:1,status:'PASS',scope:'LOCAL_METHANE_COMPARISON',checks,downloads:await transfers.finish(),selections,layout,shots,external,exceptions}
 await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n')
}catch(e){await writeFile(join(out,'failure.json'),JSON.stringify({status:'FAIL',checks,downloads:transfers.diagnostics(),message:String(e.message),exceptions,external},null,2)+'\n');throw e;}finally{if(browser)await browser.close();if(host){host.kill();await Promise.race([new Promise(r=>host.once('exit',r)),pause(2000)]);}await writeFile(join(out,'host-stderr.log'),stderr);}
