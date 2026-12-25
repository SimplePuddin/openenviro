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
const [py,outArg,...rest]=process.argv.slice(2);assert.ok(py&&outArg&&!rest.length,'Usage: verify_workshop PYTHON NEW_EVIDENCE_DIR');
const out=resolve(outArg);await mkdir(out);
const env=process.env,candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];const executable=candidates.find(p=>p&&existsSync(p));assert.ok(executable,'No Chromium/Chrome/Edge found');
const pause=ms=>new Promise(r=>setTimeout(r,ms));async function until(fn,label,timeout=90000){const stop=Date.now()+timeout;let last;while(Date.now()<stop){try{const r=await fn();if(r)return r;}catch(e){last=e;}await pause(100);}throw Error('Timeout '+label+(last?' '+last.message:''));}
const hash=x=>createHash('sha256').update(x).digest('hex'),checks=[],layout=[],exceptions=[],external=[],shots={};let browser,host,local,stdout='',stderr='';const pass=x=>{checks.push(x);console.log('WORKSHOP PASS:',x);};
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
 const selections=[],selector='#progressFile'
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
   if(await evaljs('!!document.getElementById("cityDesk")'))await idle()
 }
 const visible=id=>evaljs(`!!$('${id}')`)
 await input('lang','tr')
 await press('deskOpen')
 const page=await capture(()=>press('city-workshop'),'OpenEnviro_Compost.html','workshop.html')
 assert.ok(page.length>25000&&page.length<300000&&!page.includes(new URL(url).hash))
 pass('synthetic-only-download')
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1})
 const open=async()=>{
   const address=pathToFileURL(join(downloads,'workshop.html')).href
   const nav=await send('Page.navigate',{url:address})
   assert.ok(!nav.errorText)
   await until(()=>evaljs(`location.href===${JSON.stringify(address)}&&document.readyState==='complete'&&!!document.getElementById('guess')`),'offline exercise',12000)
   assert.ok(await evaljs("document.documentElement.lang==='tr'&&$('meter').value===0&&$('year').options.length===20"))
 }
 await open()
 for(const phase of ['lesson','review']){
   for(const lang of ['tr','en','de']){
     await input('locale',lang)
     if(phase==='review')await press('ask')
     for(const width of [320,390,768,1280]){
       await viewport(width)
       for(const mode of ['light','dark']){
         await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:mode}]})
         await frames()
         const x=await evaljs(`(()=>{
           const q=s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length>0)
           return {phase:$('proposal')?'review':'lesson',language:document.documentElement.lang,width:innerWidth,
            fits:document.documentElement.scrollWidth<=document.documentElement.clientWidth&&q('nav,main,.card,.hero').every(e=>e.scrollWidth<=e.clientWidth+1),
            labels:q('input,select').every(e=>e.labels.length||e.getAttribute('aria-label'))&&q('button').every(e=>e.textContent.trim()),
            targets:q('button,input,select,summary').every(e=>e.offsetHeight>=44&&e.offsetWidth>=40),
            contrast:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}
         })()`)
         assert.deepEqual(x,{phase,language:lang,width,fits:true,labels:true,targets:true,contrast:mode})
         layout.push(x)
         if(lang==='tr'&&mode==='light'&&[320,1280].includes(width)){
           await evaljs(phase==='lesson'?'scrollTo(0,0)':"$('review').scrollIntoView({block:'center'})")
           await frames()
           await screenshot(phase+'-'+width+'.png')
         }
       }
     }
   }
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]})
 await input('locale','tr')
 assert.ok(!await visible('proposal'))
 pass('offline-and-labelled')
 async function submit(x,u,result){
   await input('guess',x)
   await input('unit',u)
   await press('check')
   assert.equal(await evaljs("$('feedback').dataset.result"),result,x)
 }
 await submit('','0','wrong')
 await submit('2.525,5','0','wrong')
 assert.equal(await evaljs("$('kept').textContent"),'0')
 await submit('2525000','1','wrong')
 assert.match(await evaljs("$('feedback').textContent"),/Birim/)
 pass('unanswered-and-wrong-unit')
 await submit('2262,5','0','wrong')
 assert.match(await evaljs("$('feedback').textContent"),/Elek/)
 await press('lesson1')
 await submit('44000','0','wrong')
 assert.match(await evaljs("$('feedback').textContent"),/gelir/)
 await press('hint')
 assert.ok(await evaljs("$('method').open"))
 pass('overflow-and-missing-sales')
 const withdrawn=()=>evaljs("$('mode').dataset.withdrawn==='true'")
 await press('ask')
 assert.ok(!await withdrawn()&&await visible('proposal'))
 assert.match(await evaljs("$('difference').textContent"),/92\.400 EUR/)
 await press('cancel')
 assert.ok(!await withdrawn()&&!await visible('proposal'))
 await press('ask')
 await evaljs("window.stale=$('apply')")
 await input('year',2032)
 await evaljs('window.stale.click()')
 assert.ok(!await withdrawn()&&!await visible('proposal'))
 await press('ask')
 await input('seed',1)
 assert.ok(!await withdrawn()&&!await visible('apply'))
 pass('preview-cancel-stale-consent')
 await input('seed',0)
 await press('ask')
 await press('apply',true)
 assert.ok(await withdrawn()&&await visible('difference'))
 await input('year',2043)
 assert.match(await evaljs("$('difference').textContent"),/92\.400 EUR/)
 await input('year',2045)
 assert.match(await evaljs("$('difference').textContent"),/Hesaplanamaz/)
 await press('undo')
 assert.ok(!await withdrawn()&&!await visible('difference'))
 pass('apply-and-undo')
 await press('lesson2')
 await submit('2043','1','wrong')
 assert.match(await evaljs("$('feedback').textContent"),/rezerv/)
 await input('question',3)
 await press('ask')
 assert.match(await evaljs("$('explanation').textContent"),/2043.*2045/)
 pass('reserve-and-exhaustion')
 for(const [lang,refusal] of [['en','Refused'],['de','Abgelehnt'],['tr','reddedildi']]){
   await input('locale',lang)
   await input('question',4)
   await press('ask')
   assert.ok((await evaljs("$('explanation').textContent")).includes(refusal))
   assert.ok(!await visible('apply')&&!await withdrawn())
 }
 pass('outside-authority-refused')
 let count=0
 for(const [i,expected] of [[0,[2525,92400,2045]],[1,[2225,76175,2045]],[2,[2625,'136062,5',2045]]]){
   await input('seed',i)
   for(const value of expected){
     await submit(String(value),'0','correct')
     assert.equal(await evaljs("$('meter').value"),++count)
     await press('next')
   }
 }
 assert.equal(await evaljs("$('kept').textContent"),'13')
 pass('three-cases-nine-exercises')
 const original=await capture(()=>press('save'),'OpenEnviro_Compost_Progress.json','progress.json')
 const changed=join(out,'changed.json')
 const saved=join(downloads,'progress.json')
 await writeFile(changed,original.toString().replace('2262.5','2262.6'),{flag:'wx'})
 await send('Page.navigate',{url:'about:blank'})
 await until(()=>evaljs("location.href==='about:blank'&&document.readyState==='complete'"),'close lesson')
 await open()
 pass('export-and-reopen')
 await restore(changed,'changed')
 await until(()=>evaljs("!!$('importStatus').querySelector('[role=alert]')"),'altered file refused')
 assert.equal(await visible('acceptFile'),false)
 const refused=await evaljs(`(async()=>{
   const text=s=>new TextEncoder().encode(s)
   const valid=await encodeLog([]), first=JSON.parse(valid)
   const attacks={empty:'',oversize:' '.repeat(8193),malformed:'{',encoding:new Uint8Array([255]),array:'[]',
     duplicate:valid.replace('{','{"attempts":[],'),
     extra:valid.replace('{','{"score":9,'),version:valid.replace('/1','/2'),edition:valid.replace(first.edition,'x'),
     digest:valid.replace(first.sha256,'x'),noncanonical:' '+valid,injected:await encodeLog([[0,0,'<svg>',0]]),
     case:await encodeLog([[3,0,0,0]]),task:await encodeLog([[0,3,0,0]]),value:await encodeLog([[0,0,-1,0]]),
     year:await encodeLog([[0,2,2043.1,0]]),unit:await encodeLog([[0,1,1,2]]),type:await encodeLog([[true,0,1,0]]),
     arity:await encodeLog([[0,0,1,0,0]]),limit:await encodeLog(Array(7).fill([1,0,1,0]))}
   const rejected=[]
   for(const [key,value] of Object.entries(attacks)){
     try{await decodeLog(typeof value==='string'?text(value):value)}catch{rejected.push(key)}
   }
   return rejected
 })()`)
 assert.equal(refused.length,20)
 await evaljs(`window.readOnce=File.prototype.arrayBuffer;File.prototype.arrayBuffer=function(){
    if(this!==$("progressFile").files[0])return window.readOnce.call(this)
    return new Promise(resolve=>window.late=()=>window.readOnce.call(this).then(resolve))
 };true`)
 await restore(saved,'stale')
 await until(()=>evaljs("typeof window.late==='function'"),'delayed import')
 await input('year',2032)
 await evaljs("File.prototype.arrayBuffer=window.readOnce;window.late()")
 await frames()
 assert.ok(!await visible('acceptFile')&&await evaljs("$('meter').value===0"))
 pass('refuse-edited-and-stale-progress')
 await restore(saved,'cancel')
 await press('rejectFile')
 assert.equal(await evaljs("$('meter').value"),0)
 await restore(saved,'replace')
 await until(()=>visible('acceptFile'),'review before restore')
 assert.equal(await evaljs("$('meter').value"),0)
 await press('acceptFile')
 assert.equal(await evaljs("$('meter').value"),9)
 assert.deepEqual(await evaljs("[...$('attempts').querySelectorAll('dd')].map(e=>e.textContent.includes('Doğru'))"),[...Array(4).fill(false),...Array(9).fill(true)])
 const replayed=await capture(()=>press('save'),'OpenEnviro_Compost_Progress.json','replayed.json')
 assert.deepEqual(replayed,original)
 pass('replace-regrade-identical')
 assert.deepEqual(exceptions,[]);assert.deepEqual(external,[])
 const receipt={schemaVersion:1,status:'PASS',scope:'COMPOST_WORKSHOP',checks,downloads:await transfers.finish(),
    selections,layout,shots,refused,external,exceptions,transport:browser.transport}
 await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n')
}catch(e){
 await writeFile(join(out,'failure.json'),JSON.stringify({status:'FAIL',checks,downloads:transfers.diagnostics(),message:String(e.message),exceptions,external},null,2)+'\n')
 throw e
}finally{
 if(browser)await browser.close()
 if(host){host.kill();await Promise.race([new Promise(r=>host.once('exit',r)),pause(2000)])}
 await writeFile(join(out,'host-stderr.log'),stderr)
}
