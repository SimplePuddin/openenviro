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
const [py,outArg,...rest]=process.argv.slice(2);assert.ok(py&&outArg&&!rest.length,'Usage: verify_capacity PYTHON NEW_EVIDENCE_DIR');
const out=resolve(outArg);await mkdir(out);
const env=process.env,candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];const executable=candidates.find(p=>p&&existsSync(p));assert.ok(executable,'No Chromium/Chrome/Edge found');
const pause=ms=>new Promise(r=>setTimeout(r,ms));async function until(fn,label,timeout=90000){const stop=Date.now()+timeout;let last;while(Date.now()<stop){try{const r=await fn();if(r)return r;}catch(e){last=e;}await pause(100);}throw Error('Timeout '+label+(last?' '+last.message:''));}
const hash=x=>createHash('sha256').update(x).digest('hex'),checks=[],layout=[],exceptions=[],external=[],shots={};let browser,host,local,stdout='',stderr='';const pass=x=>{checks.push(x);console.log('CAPACITY REVIEW PASS:',x);};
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
 const selections=[],selector='#city-copy-file'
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
 const source=async()=>{
   await input('cap-source','Teaching case')
   await input('cap-date','2030-02-28')
 }
 async function layouts(phase){
   for(const language of ['en','de','tr']){
     await input('lang',language)
     for(const width of [320,390,768,1280]){
       await viewport(width);await frames()
       const result=await evaljs(`(()=>{
         const inputs=[...document.querySelectorAll('#cityDesk input,#cityDesk select')]
         const controls=[...document.querySelectorAll('#cityDesk button,#cityDesk input:not([type=checkbox]),#cityDesk select')]
         const years=[...document.querySelectorAll('#cap-years tbody th')]
         return {language:document.documentElement.lang,width:innerWidth,
           fits:document.documentElement.scrollWidth<=document.documentElement.clientWidth,
           labels:inputs.every(x=>x.labels.length>0),
           targets:controls.every(x=>x.getBoundingClientRect().height>=44),
           years:years.length,single:years.every(x=>{const r=document.createRange();r.selectNodeContents(x);return r.getClientRects().length===1})}
       })()`)
       assert.deepEqual(result,{language,width,fits:true,labels:true,targets:true,years:phase==='review'?20:0,single:true})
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
 assert.equal(await visible('city-capacity-assistant'),false)
 await city('approve','city-capacity-assistant')
 const original=await backup('original')
 assert.equal(original.current.doc.revision,1)
 const project=original.current.doc.id
 pass('approved-teaching-city')
 await city('capacity-assistant','cap-question')
 await city('cap-check','cap-question')
 assert.equal(await evaljs('document.activeElement.id'),'cap-question')
 await input('cap-question','Nüfus 110000 kg olursa?')
 await source()
 await city('cap-check','cap-question')
 assert.equal(await evaljs("$('cap-question').getAttribute('aria-invalid')"),'true')
 await press('cap-sample-0')
 await layouts('form')
 assert.equal(await evaljs("$('cap-question').value"),'Nüfus 110000 kişi olursa?')
 pass('keyboard-and-invalid-question')
 await city('cap-check','cap-ack')
 assert.equal(await rev(),1)
 assert.match(await evaljs("$('cap-projected').innerText"),/2031 · C \+ Ortak bertaraf/)
 assert.equal(await evaljs("document.querySelector('#cap-years tbody tr').children[3].innerText"),'-730')
 await press('cap-gate-common')
 assert.equal(await evaljs("document.querySelector('#cap-years tbody tr').children[3].innerText"),'-511')
 await press('cap-gate-C')
 await layouts('review')
 pass('two-gaps-twenty-years-and-layouts')
 assert.ok(await evaljs("$('city-cap-apply').disabled"))
 await press('cap-ack',true)
 assert.ok(await evaljs("!$('city-cap-apply').disabled"))
 await press('cap-ack',true)
 assert.ok(await evaljs("$('city-cap-apply').disabled"))
 await city('cap-cancel','city-backup')
 assert.deepEqual((await backup('cancel')).raw,original.raw)
 pass('revoked-and-cancelled-byte-identical')
 await city('capacity-assistant','cap-method')
 await input('cap-method','form')
 await input('cap-basePopulation','110000')
 await input('cap-mode','manual')
 await input('cap-gate','C')
 await input('cap-unit','t/year')
 await input('cap-value','8029')
 await source()
 await city('cap-check','cap-value')
 assert.equal(await evaljs("$('cap-value').getAttribute('aria-invalid')"),'true')
 await input('cap-value','8030')
 await city('cap-check','cap-ack')
 assert.match(await evaljs("$('cap-limits').innerText"),/2031 · Ortak bertaraf/)
 await press('cap-ack',true)
 await city('cap-edit','cap-mode')
 assert.equal(await visible('cap-ack'),false)
 assert.equal(await evaljs("$('cap-basePopulation').value"),'110000')
 pass('one-limit-and-revoked-edit')
 await input('cap-mode','cover')
 await city('cap-check','cap-ack')
 assert.equal(await evaljs("$('cap-ack').checked"),false)
 await press('cap-ack',true)
 await city('cap-apply','city-backup')
 assert.equal(await rev(),2)
 const applied=await backup('applied')
 assert.deepEqual(applied.past,[original.current])
 assert.equal(applied.current.routing.sites[2].capacity,'22')
 assert.equal(applied.current.routing.capacity,'81.4')
 assert.equal(applied.current.doc.parameters.basePopulation.value,110000)
 const csv=await capture(()=>press('city-route-csv'),'OpenEnviro_Routing.csv','annual.csv')
 assert.equal(csv.toString().trim().split('\n').length,81)
 pass('atomic-revision-and-annual-export')
 await city('undo','city-redo')
 const undo=await backup('undo')
 assert.equal(undo.current.doc.revision,3)
 assert.deepEqual(undo.current.routing,original.current.routing)
 assert.deepEqual(undo.future,[applied.current])
 await city('redo','city-undo')
 const redo=await backup('redo')
 assert.equal(redo.current.doc.revision,4)
 assert.deepEqual(redo.current.routing,applied.current.routing)
 assert.deepEqual(redo.current.doc.parameters,applied.current.doc.parameters)
 pass('undo-redo-and-new-revisions')
 await city('home','city-copy-file')
 const filename=join(downloads,'undo.oecity')
 await restore(filename,'undo')
 await city('restore','city-approve')
 await city('approve','city-redo')
 assert.notEqual(await evaljs("$('cityDesk').dataset.project"),project)
 await city('redo','city-backup')
 const reopened=await backup('reopened')
 const normalize=doc=>({...doc,id:project})
 assert.deepEqual(normalize(reopened.current.doc),redo.current.doc)
 assert.deepEqual(reopened.current.routing,applied.current.routing)
 const replay=await capture(()=>press('city-route-csv'),'OpenEnviro_Routing.csv','replayed.csv')
 const metrics=bytes=>bytes.toString().trim().split('\n').slice(1).map(r=>r.split(',').slice(0,15))
 assert.deepEqual(metrics(csv),metrics(replay))
 pass('original-file-reopens-and-recomputes')
 // Hold the real response while another tab advances this same project.
 await city('capacity-assistant','cap-method')
 await input('cap-method','form');await input('cap-basePopulation','120000');await source()
 await evaljs(`window.priorFetch=window.fetch;window.fetch=async(...args)=>{
   const response=await priorFetch(...args)
   if(args[0]==='/api/desk'&&JSON.parse(args[1].body).op==='capacity-preview'){
     await new Promise(resolve=>{window.releasePreview=resolve})
   }
   return response
 };$('city-cap-check').click();true`)
 await until(()=>evaljs('!!window.releasePreview'),'held proposal')
 await evaljs(`(async()=>{
   const d=$('cityDesk').dataset
   const changed=await api('desk',{op:'undo',id:d.project,revision:Number(d.revision)})
   const channel=new BroadcastChannel('oe-city-update-v1')
   channel.postMessage(changed.view.doc)
   channel.close()
   return true
 })()`)
 await until(()=>evaljs("$('cityDesk').dataset.page==='home'"),'sibling revision')
 await evaljs('window.fetch=priorFetch;releasePreview();true')
 await idle();await frames()
 assert.ok(!await visible('cap-ack')&&!await visible('cap-years'))
 assert.equal(await evaljs("$('cityDesk').dataset.page"),'home')
 pass('late-response-discarded')
 assert.deepEqual(exceptions,[]);assert.deepEqual(external,[])
 const receipt={schemaVersion:1,status:'PASS',scope:'PROJECT_CAPACITY_REVIEW',checks,downloads:await transfers.finish(),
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
