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
const [py,outArg,...rest]=process.argv.slice(2);assert.ok(py&&outArg&&!rest.length,'Usage: verify_landfill PYTHON NEW_EVIDENCE_DIR');
const out=resolve(outArg);await mkdir(out);
const env=process.env,candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];const executable=candidates.find(p=>p&&existsSync(p));assert.ok(executable,'No Chromium/Chrome/Edge found');
const pause=ms=>new Promise(r=>setTimeout(r,ms));async function until(fn,label,timeout=90000){const stop=Date.now()+timeout;let last;while(Date.now()<stop){try{const r=await fn();if(r)return r;}catch(e){last=e;}await pause(100);}throw Error('Timeout '+label+(last?' '+last.message:''));}
const hash=x=>createHash('sha256').update(x).digest('hex'),checks=[],layout=[],exceptions=[],external=[],shots={};let browser,host,local,stdout='',stderr='';const pass=x=>{checks.push(x);console.log('LANDFILL PASS:',x);};
const transfers=await studioDownloads(out,downloadPath=>
  browser.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath}));
const {downloads,capture}=transfers;
try{
 host=spawn(py,['-B','tools/science/studio/workspace.py','--no-browser'],{stdio:['ignore','pipe','pipe'],windowsHide:true});let hostError,hostExit=false;host.on('error',e=>hostError=e);host.on('exit',()=>hostExit=true);host.stdout.on('data',x=>stdout=(stdout+x).slice(-4000));host.stderr.on('data',x=>stderr=(stderr+x).slice(-4000));
 const url=await until(()=>{if(hostError||hostExit)throw Error('Local scientific host failed: '+stderr);return stdout.match(/http:\/\/127\.0\.0\.1:\d+\/#[-_A-Za-z0-9]{43}/)?.[0];},'local host',15000);local=new URL(url).origin;
 browser=await launchStudioBrowser(executable,out,m=>{transfers.observe(m);if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(m.method==='Network.requestWillBeSent'&&/^https?:/i.test(m.params.request.url)&&new URL(m.params.request.url).origin!==local)external.push(new URL(m.params.request.url).origin);});const send=browser.send;
 const evaljs=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result?.value;};
 const input=(id,v)=>evaljs(`(()=>{const e=document.getElementById(${JSON.stringify(id)});if(!e||e.disabled)throw Error('Disabled or missing');for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;e.value=${JSON.stringify(v)};e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true;})()`);
 const viewport=async w=>{await send('Emulation.setDeviceMetricsOverride',{width:w,height:900,deviceScaleFactor:1,mobile:false});await until(()=>evaljs(`innerWidth===${w}`),'viewport',5000);};
 const screenshot=async name=>{const x=await send('Page.captureScreenshot',{format:'png'}),raw=Buffer.from(x.data,'base64');await writeFile(join(out,name),raw);shots[name]=hash(raw);};
 const ready=()=>until(()=>evaljs('document.documentElement.dataset.ready==="true"'),'UI initialization',15000);
 const selections=[],selector='#site-file'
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
 const frames=()=>evaljs('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
 const idle=()=>until(()=>evaljs("!$('cityDesk').inert&&$('cityDesk').getAttribute('aria-busy')==='false'"),'city idle')
 async function press(id,space=false){
   await until(()=>evaljs(`!!$('${id}')&&!$('${id}').closest('[inert]')&&!$('${id}').disabled&&$('${id}').getClientRects().length>0`),id)
   await frames()
   assert.ok(await evaljs(`$('${id}').focus();document.activeElement===$('${id}')`),id)
   for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:space?' ':'Enter',
     code:space?'Space':'Enter',windowsVirtualKeyCode:space?32:13,...(!space&&type==='keyDown'?{text:'\r'}:{})})
   await idle()
 }
 const visible=id=>evaljs(`!!$('${id}')`)
 const rev=()=>evaljs("Number($('cityDesk').dataset.revision)")
 const city=async (id,next)=>{await press('city-'+id);assert.ok(await visible(next),id+' → '+next+' '+await evaljs("$('city-message').textContent"))}
 const backup=async name=>{
   const raw=await capture(()=>press('city-backup'),'OpenEnviro_City.oecity',name+'.oecity')
   const [magic,sum,body]=raw.toString().split('\n')
   assert.equal(magic,'OE-CITY/5');assert.equal(sum,hash(body))
   return {raw,...JSON.parse(body)}
 }
 async function layouts(phase){
   for(const language of ['en','de','tr']){
     await input('lang',language)
     for(const width of [320,390,768,1280]){
       await viewport(width);await frames()
       const result=await evaljs(`(()=>{
         const inputs=[...document.querySelectorAll('#cityDesk input,#cityDesk select')]
         const controls=[...document.querySelectorAll('#cityDesk button,#cityDesk input:not([type=checkbox]),#cityDesk select')]
         const years=[...document.querySelectorAll('#site-year option')]
         return {language:document.documentElement.lang,width:innerWidth,
           fits:document.documentElement.scrollWidth<=document.documentElement.clientWidth,
           labels:inputs.every(x=>x.labels.length>0),
           targets:controls.filter(x=>!x.closest('[hidden]')).every(x=>x.getBoundingClientRect().height>=44),
           years:years.length,single:new Set(years.map(x=>x.value)).size===years.length}
       })()`)
       assert.deepEqual(result,{language,width,fits:true,labels:true,targets:true,years:phase==='review'?30:0,single:true})
       layout.push({phase,...result})
       if(language==='tr'&&[320,1280].includes(width)){
         await evaljs("window.scrollTo(0,0)");await frames()
         await screenshot(phase+'-'+width+'.png')
       }
     }
   }
 }
 await input('lang','tr')
 await press('deskOpen')
 await city('compost-example','city-approve')
 assert.equal(await visible('city-dispatch'),false)
 await city('approve','city-dispatch')
 const original=await backup('original')
 assert.equal(original.current.doc.revision,1)
 await city('dispatch','net-ok')
 assert.equal(await evaljs("$('city-net-run').disabled"),true)
 await press('net-ok',true)
 await city('net-run','city-site')
 await city('site','site-ok')
 assert.ok(await evaljs("$('city-site-run').disabled&&$('site-rain').value==='800'"))
 pass('reviewed-network-and-consent')
 await layouts('form')
 await press('site-ok',true)
 await input('site-capDepth','-1')
 assert.ok(await evaljs("!$('site-ok').checked&&$('city-site-run').disabled"))
 await press('site-ok',true)
 await press('city-site-run')
 assert.equal(await evaljs("$('site-capDepth').getAttribute('aria-invalid')"),'true')
 assert.ok(!await visible('site-output'))
 await input('site-capDepth','0,6')
 await press('site-ok',true)
 await city('site-run','site-year')
 assert.match(await evaljs("$('site-summary').textContent"),/20.371,25/)
 assert.match(await evaljs("$('site-water').textContent"),/618,75/)
 pass('invalid-revoked-and-comma')
 await layouts('review')
 await press('city-site-closed')
 assert.equal(await evaljs("$('site-year').value"),'2048')
 await press('city-site-peak')
 assert.equal(await evaljs("$('site-year').value"),'2049')
 assert.match(await evaljs("$('site-summary').textContent"),/Kapanış sonrası/)
 await input('site-year','2060')
 assert.match(await evaljs("$('site-summary').textContent"),/2060/)
 pass('years-closure-and-peak')
 const save=(ext,to)=>capture(()=>press('city-site-'+ext),'OpenEnviro_Landfill.'+ext,to+'.'+ext)
 const first=await save('csv','annual')
 const settings=await save('json','inputs')
 const inputs=JSON.parse(settings)
 assert.ok(!('years' in inputs)&&inputs.settings.capDepth==='0.6')
 assert.equal(first.toString().trim().split('\n').length,31)
 assert.ok(!await visible('city-site-months'))
 pass('annual-and-inputs-only')
 await city('site-edit','site-ok')
 assert.ok(!await visible('city-site-csv')&&!await evaljs("$('site-ok').checked"))
 await input('site-step','monthly')
 await press('site-ok',true)
 await city('site-run','site-month')
 await input('site-year','2032')
 const entire=await evaljs("$('site-water').textContent")
 await input('site-month','2')
 assert.notEqual(await evaljs("$('site-water').textContent"),entire)
 await input('site-year','2055')
 assert.equal(await evaljs("$('site-month').value"),'0')
 const monthly=await save('csv','monthly')
 assert.notDeepEqual(monthly,first)
 const periods=await capture(()=>press('city-site-months'),'OpenEnviro_Landfill_Months.csv','periods.csv')
 assert.equal(periods.toString().trim().split('\n').length,361)
 pass('months-and-treatment')
 await city('site-edit','site-ok')
 await restore(join(out,'downloads','inputs.json'),'inputs')
 await city('site-replay','site-ok')
 assert.equal(await evaljs("$('site-step').value"),'annual')
 assert.ok(!await visible('site-output')&&!await evaljs("$('site-ok').checked"))
 await press('site-ok',true);await city('site-run','site-year')
 assert.deepEqual(first,await save('csv','replayed'))
 await city('site-back','city-net-back')
 await city('net-back','city-backup')
 assert.deepEqual(original.raw,(await backup('after')).raw)
 pass('original-file-recomputed-and-unchanged')
 await city('dispatch','net-ok')
 await press('net-ok',true);await city('net-run','city-site')
 await city('site','site-ok');await press('site-ok',true)
 await evaljs(`window.priorFetch=window.fetch;window.fetch=async(...args)=>{
   const response=await priorFetch(...args)
   if(args[0]==='/api/desk'&&JSON.parse(args[1].body).op==='site-run'){
     await new Promise(resolve=>{window.releaseRun=resolve})
   }
   return response
 };$('city-site-run').click();true`)
 await until(()=>evaljs('!!window.releaseRun'),'held run')
 await evaljs(`(()=>{
   const d=$('cityDesk').dataset,channel=new BroadcastChannel('oe-city-update-v1')
   channel.postMessage({id:d.project,revision:Number(d.revision)+1});channel.close();return true
 })()`)
 await until(()=>evaljs("$('cityDesk').dataset.page==='home'"),'sibling revision')
 await evaljs('window.fetch=priorFetch;releaseRun();true')
 await idle();await frames()
 assert.ok(!await visible('site-output')&&!await visible('city-site-csv'))
 assert.equal(await evaljs("$('cityDesk').dataset.page"),'home')
 pass('late-response-discarded')
 assert.deepEqual(exceptions,[]);assert.deepEqual(external,[])
 const receipt={schemaVersion:1,status:'PASS',scope:'LINKED_LANDFILL',checks,downloads:await transfers.finish(),
   selections,layout,shots,external,exceptions,transport:browser.transport}
 await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n')
}catch(e){
 await writeFile(join(out,'failure.json'),JSON.stringify({status:'FAIL',checks,downloads:transfers.diagnostics(),message:String(e.message),exceptions,external},null,2)+'\n')
 throw e
}finally{
 if(browser)await browser.close()
 if(host){host.kill();await Promise.race([new Promise(r=>host.once('exit',r)),pause(2000)])}
 await writeFile(join(out,'host-stderr.log'),stderr)
}
