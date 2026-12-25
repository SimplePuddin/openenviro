// Real scientific host, real exports, no external traffic.
import {pathToFileURL} from 'node:url'
import {verifyReadableSelection} from '../../studios/download_sync.mjs'
import {studioDownloads} from './studio_downloads.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {launchStudioBrowser} from './studio_startup.mjs';
const [py,outArg,...rest]=process.argv.slice(2);assert.ok(py&&outArg&&!rest.length,'Usage: verify_folio PYTHON NEW_EVIDENCE_DIR');
const out=resolve(outArg);await mkdir(out);
const env=process.env,candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];const executable=candidates.find(p=>p&&existsSync(p));assert.ok(executable,'No Chromium/Chrome/Edge found');
const pause=ms=>new Promise(r=>setTimeout(r,ms));async function until(fn,label,timeout=90000){const stop=Date.now()+timeout;let last;while(Date.now()<stop){try{const r=await fn();if(r)return r;}catch(e){last=e;}await pause(100);}throw Error('Timeout '+label+(last?' '+last.message:''));}
const hash=x=>createHash('sha256').update(x).digest('hex'),checks=[],layout=[],exceptions=[],external=[],shots={};let browser,host,local,stdout='',stderr='';const pass=x=>{checks.push(x);console.log('REPORT PASS:',x);};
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
 const selections=[],selector='#fr-file'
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
         const years=[...document.querySelectorAll('#fr-focus option')]
         return {language:document.documentElement.lang,width:innerWidth,
           fits:document.documentElement.scrollWidth<=document.documentElement.clientWidth,
           labels:inputs.every(x=>x.labels.length>0),
           targets:controls.filter(x=>!x.closest('[hidden]')).every(x=>x.getBoundingClientRect().height>=44),
           years:years.length,single:new Set(years.map(x=>x.value)).size===years.length}
       })()`)
       assert.deepEqual(result,{language,width,fits:true,labels:true,targets:true,years:phase==='form'?31:0,single:true})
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

 async function startStudy(){
   await city('dispatch','net-ok')
   await press('net-ok',true);await city('net-run','city-site')
   await city('site','site-ok');await press('site-ok',true)
   await city('site-run','city-impact');await city('impact','lc-ok')
   await city('lc-example','lc-ok');await input('lc-allocation','substitute');await press('lc-ok',true);await city('lc-run','city-capital')
   await city('capital','ci-ok');await city('ci-example','ci-ok');await press('ci-ok',true)
   await city('ci-run','city-regional');await city('regional','city-rg-example')
   await city('rg-example','rg-ok');await press('rg-ok',true);await city('rg-run','city-folio')
 }
 await startStudy()
 await city('folio','fr-ok')
 assert.ok(await evaljs("$('fr-length').value===''&&$('city-fr-run').disabled&&!$('fr-ok').checked&&$('city-fr-check').disabled"))
 await layouts('form')
 pass('fresh-approved-plan')
 await city('fr-example','fr-ok')
 await press('fr-ok',true);await input('fr-width','90')
 assert.ok(await evaljs("!$('fr-ok').checked&&$('city-fr-run').disabled"))
 await press('fr-ok',true);await press('city-fr-run')
 assert.ok(await evaljs("$('fr-width').getAttribute('aria-invalid')==='true'&&!$('fr-summary')"))
 await input('fr-width','100,0');await input('fr-asOf','2033-01-01')
 await press('fr-ok',true);await press('city-fr-run')
 assert.ok(await evaljs("$('fr-asOf').getAttribute('aria-invalid')==='true'&&!$('fr-summary')"))
 pass('dimension-date-and-consent')
 await city('fr-example','fr-ok')
 await input('fr-z4','?')
 await press('fr-ok',true);await city('fr-run','fr-summary')
 assert.match(await evaljs("$('fr-summary').textContent"),/Eksik kot.*Z5/)
 assert.ok(await evaljs("$('city-fr-html').disabled&&!$('fr-release').checked"))
 pass('missing-height-withholds-earthworks')
 await city('fr-edit','fr-ok');await input('fr-z4','100')
 await press('fr-ok',true);await city('fr-run','fr-summary')
 await layouts('review')
 assert.match(await evaljs("$('fr-summary').textContent"),/25 m.*2\.500 m².*Kazı5\.000 m³.*Dolgu5\.000 m³/)
 assert.ok(await evaljs("$('fr-diagram').naturalWidth>0&&$('fr-diagram').alt.length>8"))
 assert.ok(await evaljs("$('cityDesk').innerText.includes('10.500 m²')"))
 pass('scaled-section-and-both-earthworks')
 const save=(ext,to)=>capture(()=>press('city-fr-'+ext),'OpenEnviro_Site_Report.'+ext,to+'.'+ext,{check:async()=>{
   const alert=await evaljs("$('city-message').getAttribute('role')==='alert'?$('city-message').textContent:''")
   assert.equal(alert,'')
 }})
 const originalHTML={}
 for(const tag of ['en','de','tr']){
   await input('lang',tag);await frames()
   assert.ok(await evaljs("!$('fr-release').checked&&['html','csv','dxf'].every(k=>$('city-fr-'+k).disabled)"))
   await press('fr-release',true)
   originalHTML[tag]=await save('html',tag)
   assert.ok(originalHTML[tag].toString().startsWith('<!doctype html><html lang="'+tag+'">'))
 }
 const csv=await save('csv','annual'),cad=await save('dxf','metres')
 assert.equal(csv.toString().trim().split('\n').length,31)
 assert.equal(cad.toString().split('\r\n3DFACE\r\n').length,9)
 pass('consented-html-csv-and-metre-dxf')
 await city('fr-edit','fr-ok');await city('fr-clear','fr-ok')
 const changed=Buffer.from(originalHTML.tr.toString().replace('P30','P31'))
 assert.ok(!changed.equals(originalHTML.tr))
 const broken=join(out,'changed.html')
 await writeFile(broken,changed,{flag:'wx'})
 async function choose(path,key,bytes){
   await restore(path,key)
   await until(()=>evaljs("!!$('fr-file').dataset.sha256||!!$('fr-file').getAttribute('aria-invalid')"),'read '+key)
   assert.equal(await evaljs("$('fr-file').dataset.sha256"),hash(bytes))
   assert.ok(await evaljs("!$('city-fr-check').disabled&&!$('fr-ok').checked&&!$('fr-summary')"))
   assert.deepEqual(await readFile(path),bytes)
 }
 await choose(broken,'changed',changed);await press('city-fr-check')
 assert.ok(await evaljs("$('fr-file').getAttribute('aria-invalid')==='true'&&$('fr-width').value===''&&!$('fr-summary')"))
 pass('changed-report-rejected')
 for(const tag of ['en','de','tr']){
   await choose(join(out,'downloads',tag+'.html'),tag,originalHTML[tag])
   await press('city-fr-check')
   assert.ok(await evaljs("$('fr-note').textContent.includes('"+hash(originalHTML[tag])+"')&&$('fr-width').value==='100'&&!$('fr-ok').checked&&$('city-fr-run').disabled&&!$('fr-summary')"),tag)
 }
 await press('fr-ok',true);await city('fr-run','fr-summary')
 await press('fr-release',true)
 assert.deepEqual(await save('html','replayed'),originalHTML.tr)
 pass('three-originals-and-byte-identical-replay')
 await city('fr-back','rg-site');await city('rg-back','city-ci-back')
 await city('ci-back','city-lc-back');await city('lc-back','city-site-back')
 await city('site-back','city-net-back');await city('net-back','city-backup')
 assert.deepEqual(original.raw,(await backup('after')).raw)
 pass('unchanged-city')
 await startStudy()
 await city('folio','fr-ok');await city('fr-example','fr-ok')
 await press('fr-ok',true)
 await evaljs(`window.priorFetch=window.fetch;window.fetch=async(...args)=>{
   const response=await priorFetch(...args)
   if(args[0]==='/api/desk'&&JSON.parse(args[1].body).op==='folio-run'){
     await new Promise(resolve=>{window.releaseRun=resolve})
   }
   return response
 };$('city-fr-run').click();true`)
 await until(()=>evaljs('!!window.releaseRun'),'held report')
 await evaljs(`(()=>{
   const d=$('cityDesk').dataset,channel=new BroadcastChannel('oe-city-update-v1')
   channel.postMessage({id:d.project,revision:Number(d.revision)+1});channel.close();return true
 })()`)
 await until(()=>evaljs("$('cityDesk').dataset.page==='home'"),'sibling revision')
 await evaljs('window.fetch=priorFetch;releaseRun();true')
 await idle();await frames()
 assert.ok(!await visible('fr-summary')&&!await visible('city-fr-html'))
 pass('late-response-discarded')
 const print=[],papers={}
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1})
 for(const tag of ['en','de','tr']){
   const url=pathToFileURL(join(out,'downloads',tag+'.html')).href
   const nav=await send('Page.navigate',{url})
   assert.ok(!nav.errorText)
   await until(()=>evaljs(`location.href===${JSON.stringify(url)}&&document.readyState==='complete'`),'offline report')
   for(const width of [320,390,768,1280]){
     await viewport(width);await frames()
     const state=await evaljs(`(()=>{
       const q=s=>[...document.querySelectorAll(s)]
       const t=q('.scroll'),years=q('#annual table')
       for(const v of t)v.focus()
       return {lang:document.documentElement.lang,width:innerWidth,
         fits:document.documentElement.scrollWidth<=document.documentElement.clientWidth,
         sections:q('nav a').filter(a=>document.querySelector(a.hash)).length,
         safe:!q('script,iframe,form,object,embed,link,base,[src]').length,
         tables:t.filter(el=>el.tabIndex===0&&el.getAttribute('aria-label')&&el.querySelector('caption')&&el.querySelector('th[scope=row]')).length,
         rows:years.map(table=>table.tBodies[0].rows.length),figures:q('figure svg').length,
         sources:q('#sources tbody tr').length,proof:q('#sources code').every(e=>/^[0-9a-f]{64}$/.test(e.innerText)),
         focus:document.activeElement===t.at(-1)}
     })()`)
     assert.deepEqual(state,{lang:tag,width,fits:true,sections:4,safe:true,tables:5,rows:[30,30],figures:6,sources:6,proof:true,focus:true})
     print.push(state)
   }
   const pdf=Buffer.from((await send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true})).data,'base64')
   assert.ok(pdf.length>15000&&pdf.toString('ascii',0,5)==='%PDF-'&&pdf.toString('latin1').trim().endsWith('%%EOF'))
   papers[tag]=hash(pdf)
   await writeFile(join(out,tag+'.pdf'),pdf,{flag:'wx'})
 }
 pass('offline-three-languages-and-a4')
 assert.deepEqual(exceptions,[]);assert.deepEqual(external,[])
 const receipt={schemaVersion:1,status:'PASS',scope:'CELL_REPORT',checks,downloads:await transfers.finish(),
   selections,layout,shots,print,papers,external,exceptions,transport:browser.transport}
 await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n')

}catch(e){
 await writeFile(join(out,'failure.json'),JSON.stringify({status:'FAIL',checks,downloads:transfers.diagnostics(),message:String(e.message),exceptions,external},null,2)+'\n')
 throw e
}finally{
 if(browser)await browser.close()
 if(host){host.kill();await Promise.race([new Promise(r=>host.once('exit',r)),pause(2000)])}
 await writeFile(join(out,'host-stderr.log'),stderr)
}
