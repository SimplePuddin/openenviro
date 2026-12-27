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
const [py,outArg,...rest]=process.argv.slice(2);assert.ok(py&&outArg&&!rest.length,'Usage: verify_links PYTHON NEW_EVIDENCE_DIR');
const out=resolve(outArg);await mkdir(out);
const env=process.env,candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];const executable=candidates.find(p=>p&&existsSync(p));assert.ok(executable,'No Chromium/Chrome/Edge found');
const pause=ms=>new Promise(r=>setTimeout(r,ms));async function until(fn,label,timeout=90000){const stop=Date.now()+timeout;let last;while(Date.now()<stop){try{const r=await fn();if(r)return r;}catch(e){last=e;}await pause(100);}throw Error('Timeout '+label+(last?' '+last.message:''));}
const hash=x=>createHash('sha256').update(x).digest('hex'),checks=[],layout=[],exceptions=[],external=[],shots={};let browser,host,local,stdout='',stderr='';const pass=x=>{checks.push(x);console.log('LINKS PASS:',x);};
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
 const t=n=>evaljs("$('link-"+n+"').textContent")
 const disabled=n=>evaljs("$('city-link-"+n+"').disabled")
 const click=n=>press('city-link-'+n)
 const set=(n,v)=>input('link-'+n,v)
 const shot=async n=>{await evaljs('window.scrollTo(0,0)');await frames();await screenshot(n+'.png')}
 await input('lang','tr')
 await press('deskOpen')
 await city('blank','city-mode-2')
 await press('city-mode-2')
 const fields={title:'Çınar · S1',city:'Çınar',country:'Sentetik',baseYear:'2030',basePopulation:'100000',
  startYear:'2031',endYear:'2050',designYear:'2031',annualPopulationGrowth:'0',baseWasteRate:'1',
  annualWasteRateGrowth:'0',recyclingFraction:'20',compostFractionOfResidual:'30',compostRejectFraction:'6',
  daysInYear:'365',note:'Synthetic planning exercise S1'}
 for(const [k,v] of Object.entries(fields))await input('city-'+k,v)
 await city('preview','city-approve')
 await city('approve','city-links')
 const before=await rev()
 await city('links','city-link-example')
 assert.equal(await disabled('preview'),true)
 await click('example')
 await set('days','')
 assert.equal(await disabled('preview'),true)
 await set('days','300')
 assert.match(await t('flow-A'),/300/)
 pass('blank-city-calendar')
 await frames()
 const coords=await evaljs("(()=>{$('link-board').scrollIntoView({block:'center'});return ['city-link-port-A','city-link-in'].map(n=>{const b=$(n).getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})})()")
 const pointer=async(type,x,y,buttons)=>send('Input.dispatchMouseEvent',{type,button:'left',buttons,x,y,clickCount:1})
 await pointer('mousePressed',...coords[0],1)
 for(let i=1;i<=12;i++)await pointer('mouseMoved',...coords[0].map((v,k)=>v+(coords[1][k]-v)*i/12),1)
 await pointer('mouseReleased',...coords[1],0)
 assert.match(await t('load'),/300.*500/)
 assert.equal(await rev(),before)
 pass('pointer-connect')
 await click('preview')
 await click('cancel')
 assert.equal(await rev(),before)
 await click('preview')
 await click('approve')
 assert.equal(await rev(),before+1)
 pass('preview-cancel-confirm')
 await click('port-B')
 await click('in')
 assert.match(await t('situation'),/50 /)
 assert.match(await t('load'),/550.*500/)
 assert.equal(await rev(),before+1)
 assert.equal(await disabled('preview'),true)
 assert.match(await t('saved'),/300/)
 await shot('limit')
 pass('keyboard-overflow-preserves-approved')
 await click('return')
 assert.match(await t('situation'),/A-R.*R-A/)
 assert.equal(await t('cost'),'')
 assert.equal(await disabled('preview'),true)
 await click('return')
 pass('cycle-withheld')
 await set('offer-B','200')
 assert.match(await t('load'),/500.*500/)
 assert.match(await t('cost'),/22.000 EUR/)
 assert.match(await t('remaining'),/50 /)
 await click('preview')
 await set('offer-B','199')
 assert.ok(await evaljs("$('city-link-approve').hidden"))
 await set('offer-B','200')
 await click('preview')
 pass('changed-offer-revokes-consent')
 for(const lang of ['tr','en','de']){
  await input('lang',lang)
  for(const width of [320,390,768,1024,1280]){
   await viewport(width)
   await frames()
   const state=await evaljs("(()=>{const ui=document.querySelector('.lp');const visible=[...ui.querySelectorAll('input,select,button')].filter(e=>e.getClientRects().length);return {fits:document.documentElement.scrollWidth<=innerWidth+1&&visible.every(x=>x.getBoundingClientRect().right<=innerWidth+1&&x.getBoundingClientRect().left>=0),targets:visible.every(x=>x.getBoundingClientRect().height>=43.99),labels:visible.every(x=>x.labels?.length||x.textContent.trim()||x.getAttribute('aria-label')),value:$('link-offer-B').value}})()")
   assert.deepEqual(state,{fits:true,targets:true,labels:true,value:'200'},JSON.stringify([lang,width,state]))
   layout.push({lang,width,...state})
   if(lang==='tr'&&[390,1280].includes(width))await shot('review-'+width)
  }
 }
 await input('lang','tr')
 await click('approve')
 assert.equal(await rev(),before+2)
 assert.match(await t('saved'),/500/)
 pass('three-locales-approval')
 await click('undo')
 assert.match(await t('saved'),/300/)
 await click('redo')
 assert.match(await t('saved'),/500/)
 assert.equal(await rev(),before+4)
 pass('undo-redo')
 const approved=await capture(()=>click('save'),'OpenEnviro_City.oecity','municipal.oecity')
 const report=await capture(()=>click('report'),'OpenEnviro_Decision.txt','decision.txt')
 assert.match(report.toString(),/22.000 EUR/)
 assert.match(report.toString(),/11.000 EUR/)
 assert.ok(approved.toString().startsWith('OE-CITY/6\n'))
 pass('export-decision')
 await press('city-home')
 await restore(join(out,'downloads','municipal.oecity'),'municipal')
 await city('restore','city-approve')
 await city('approve','city-links')
 await city('links','city-link-save')
 assert.equal(await rev(),before+4)
 assert.match(await t('saved'),/500/)
 assert.equal(await evaljs("$('link-offer-B').value"),'200')
 assert.equal(await evaljs("$('link-source').value"),'OE · S1')
 const reopened=await capture(()=>click('save'),'OpenEnviro_City.oecity','reopened.oecity')
 const a=JSON.parse(approved.toString().split('\n')[2]),b=JSON.parse(reopened.toString().split('\n')[2])
 assert.notEqual(a.current.doc.id,b.current.doc.id)
 for(const row of [b.current,...b.past,...b.future])row.doc.id=a.current.doc.id
 assert.deepEqual(a,b)
 pass('reopen-local-copy')
 // Start from the actual restored /6 city, with all approved inputs intact.
 const v6=await rev()
 await click('dual')
 assert.equal(await disabled('preview'),true)
 assert.equal(await evaljs("$('link-capacity-S').value"),'')
 await set('receiver-S','S-01')
 await set('capacity-S','40')
 await set('rate-S','44')
 await set('offerS-B','50')
 assert.equal(await disabled('preview'),true)
 const path=await evaljs("(()=>{$('link-board').scrollIntoView({block:'center'});return ['city-link-port-B','city-link-in-S'].map(n=>{const b=$(n).getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})})()")
 await pointer('mousePressed',...path[0],1)
 for(let i=1;i<=15;i++)await pointer('mouseMoved',...path[0].map((v,k)=>v+(path[1][k]-v)*i/15),1)
 await pointer('mouseReleased',...path[1],0)
 assert.match(await t('load-S'),/50.*40/)
 assert.match(await t('situation'),/S.*10 /)
 assert.equal(await disabled('preview'),true)
 assert.equal(await t('cost'),'')
 assert.equal(await rev(),v6)
 await shot('dual-limit')
 pass('dual-pointer-overflow')
 await click('remove-B-S')
 assert.match(await t('flow-B'),/R 200/)
 await click('port-B')
 assert.equal(await evaljs('document.activeElement.id'),'city-link-in-S')
 await click('in-S')
 await set('capacity-S','50')
 assert.match(await t('cost'),/21.200 EUR/)
 assert.match(await t('cost'),/-800 EUR/)
 await click('port-B')
 await click('in-S')
 assert.match(await evaljs("$('city-message').textContent"),/zaten/)
 await set('offerS-B','50,000001')
 assert.match(await t('situation'),/B .*R \+ S/)
 assert.equal(await disabled('preview'),true)
 assert.equal(await t('cost'),'')
 await set('offerS-B','50')
 await set('capacity-S','49,999999')
 assert.match(await t('situation'),/0,000001/)
 await set('capacity-S','50')
 pass('dual-keyboard-gram')
 await click('trace')
 assert.equal(await evaljs('document.activeElement.id'),'link-trace-title')
 assert.deepEqual(await evaljs("[...document.querySelectorAll('.lp-mass tbody tr')].map(row=>[...row.cells].map(x=>x.textContent))"),
   [['R','300','200','500'],['S','0','50','50'],['Diğer','0','0','0']])
 const widths=await evaljs("[...document.querySelectorAll('.lp-ribbon')].map(x=>x.getBoundingClientRect().height)")
 assert.equal(widths.length,3)
 const thickness=await evaljs("[...document.querySelectorAll('.lp-ribbon')].map(x=>Number(x.getAttribute('d').split(' v')[1].split(' ')[0]))")
 assert.ok(Math.abs(thickness[0]/thickness[2]-6)<1e-10&&Math.abs(thickness[1]/thickness[2]-4)<1e-10)
 await screenshot('trace.png')
 await click('jump-offerS-B')
 assert.equal(await evaljs('document.activeElement.id'),'link-offerS-B')
 await click('preview')
 await set('offerS-B','49')
 assert.ok(await evaljs("$('city-link-approve').hidden"))
 assert.match(await t('remaining'),/1 t/)
 assert.match(await t('cost'),/21.216 EUR/)
 await set('offerS-B','50')
 await click('preview')
 pass('dual-trace-revokes')
 const dualLayout=[]
 for(const lang of ['tr','en','de']){
   await input('lang',lang)
   for(const width of [320,390,768,1024,1280]){
     await viewport(width);await frames()
     const state=await evaljs("(()=>{const ui=document.querySelector('.lp'),visible=[...ui.querySelectorAll('input,select,button')].filter(e=>e.getClientRects().length);return {fits:document.documentElement.scrollWidth<=innerWidth+1&&visible.every(x=>x.getBoundingClientRect().right<=innerWidth+1&&x.getBoundingClientRect().left>=0),targets:visible.every(x=>x.getBoundingClientRect().height>=43.99),labels:visible.every(x=>x.labels?.length||x.textContent.trim()||x.getAttribute('aria-label')),value:$('link-offerS-B').value}})()")
     assert.deepEqual(state,{fits:true,targets:true,labels:true,value:'50'},JSON.stringify([lang,width,state]))
     dualLayout.push({lang,width,...state})
     if(lang==='tr'&&[390,1280].includes(width))await shot('dual-'+width)
   }
 }
 await input('lang','tr')
 await click('approve')
 assert.equal(await rev(),v6+1)
 assert.match(await t('saved'),/R 500.*S 50/)
 pass('dual-locales-approval')
 await click('undo')
 assert.equal(await visible('link-capacity-S'),false)
 assert.match(await t('cost'),/22.000 EUR/)
 const undo=await capture(()=>click('save'),'OpenEnviro_City.oecity','redo.oecity')
 assert.ok(undo.toString().startsWith('OE-CITY/7\n'))
 await click('redo')
 assert.match(await t('cost'),/21.200 EUR/)
 const dual=await capture(()=>click('save'),'OpenEnviro_City.oecity','dual.oecity')
 const note=await capture(()=>click('report'),'OpenEnviro_Decision.txt','dual.txt')
 assert.match(note.toString(),/S-01.*50 \/ 50.*44 EUR\/t/)
 assert.ok(dual.toString().startsWith('OE-CITY/7\n'))
 await click('dual')
 assert.equal(await visible('link-capacity-S'),false)
 assert.match(await t('cost'),/22.000 EUR/)
 await click('reset')
 assert.match(await t('saved'),/R 500.*S 50/)
 pass('dual-undo-download')
 await press('city-home')
 await restore(join(out,'downloads','dual.oecity'),'dual')
 await city('restore','city-approve')
 await city('approve','city-links')
 await city('links','city-link-save')
 assert.equal(await rev(),v6+3)
 assert.match(await t('cost'),/21.200 EUR/)
 assert.equal(await evaljs("$('link-offerS-B').value"),'50')
 const restoredDual=await capture(()=>click('save'),'OpenEnviro_City.oecity','dual-copy.oecity')
 const one=JSON.parse(dual.toString().split('\n')[2]),two=JSON.parse(restoredDual.toString().split('\n')[2])
 assert.notEqual(one.current.doc.id,two.current.doc.id)
 for(const row of [two.current,...two.past,...two.future])row.doc.id=one.current.doc.id
 assert.deepEqual(one,two)
 pass('dual-reopen')
 await press('city-home')
 await city('network-example','city-approve')
 await city('approve','city-links')
 await city('links','city-link-dual-example')
 await click('dual-example')
 await click('port-B')
 await click('in-S')
 assert.match(await t('situation'),/S.*10 /)
 await set('capacity-S','50')
 assert.match(await t('cost'),/21.200 EUR/)
 await click('preview')
 await click('approve')
 assert.match(await t('saved'),/R 500.*S 50/)
 await click('back')
 assert.match(await evaljs("$('city-allocation-summary').textContent"),/R R-01.*500.*S S-01.*50.*21.200 EUR/)
 pass('example-from-workspace')
 // Same approved example and owner. Moving a card is a view change only.
 await city('links','city-map-port-A')
 await viewport(1280);await frames()
 const startRev=await rev(),map=k=>press('city-map-'+k)
 const locate=async id=>evaljs("(()=>{const r=$('city-map-"+id+"').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
 const center=async()=>{await evaljs("$('link-scene').scrollIntoView({block:'center'})");await frames()}
 const dragTo=async(a,b)=>{
   await pointer('mousePressed',...a,1)
   for(let i=1;i<=12;i++)await pointer('mouseMoved',...a.map((x,j)=>x+(b[j]-x)*i/12),1)
   await pointer('mouseReleased',...b,0);await frames()
 }
 await center()
 const startCard=await locate('move-A')
 await dragTo(startCard,[startCard[0]+42,startCard[1]+22])
 const placed=await locate('move-A')
 assert.ok(placed[0]-startCard[0]>35&&placed[1]-startCard[1]>15)
 assert.equal(await disabled('save'),false)
 assert.match(await t('cost'),/21.200 EUR/)
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40})
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40})
 assert.ok((await locate('move-A'))[1]>placed[1])
 await map('layout')
 assert.deepEqual(await locate('move-A'),startCard)
 pass('map-layout-pointer-keyboard')
 await map('cut-B-S')
 assert.match(await t('situation'),/A .* B .* S/)
 await map('shift-B-R')
 assert.match(await t('map-status'),/farklı bir teklif/)
 assert.equal(await disabled('preview'),true)
 await map('shift-A-R')
 assert.match(await t('situation'),/S.*250 /)
 assert.equal(await t('cost'),'')
 await map('undo')
 assert.match(await t('situation'),/A .* B .* S/)
 await map('redo')
 assert.match(await t('situation'),/S.*250 /)
 await map('undo')
 await center()
 await dragTo(await locate('port-B'),await locate('port-S'))
 assert.match(await t('cost'),/21.200 EUR/)
 assert.equal(await rev(),startRev)
 pass('map-route-transfer-and-undo')
 await map('cut-B-S')
 await map('port-B')
 assert.equal(await evaljs('document.activeElement.id'),'city-map-port-S')
 await map('port-S')
 await set('capacity-S','49,999999')
 assert.match(await t('situation'),/0,000001/)
 await click('resolve')
 assert.equal(await evaljs('document.activeElement.id'),'link-capacity-S')
 await click('back')
 assert.match(await evaljs("$('city-link-draft').textContent"),/0,000001/)
 assert.match(await evaljs("$('city-allocation-summary').textContent"),/21.200 EUR/)
 await city('resume-links','city-map-undo')
 assert.equal(await evaljs("$('link-capacity-S').value"),'49,999999')
 await map('undo')
 assert.match(await t('cost'),/21.200 EUR/)
 await set('capacity-S','51')
 await click('preview')
 await map('cut-B-S')
 assert.ok(await evaljs("$('city-link-approve').hidden"))
 await map('undo')
 assert.ok(await evaljs("$('city-link-approve').hidden"))
 assert.equal(await rev(),startRev)
 await click('reset')
 assert.equal(await evaljs("$('link-capacity-S').value"),'50')
 assert.equal(await disabled('save'),false)
 pass('map-draft-resume-revoke')



 assert.deepEqual(exceptions,[]);assert.deepEqual(external,[])
 const receipt={schemaVersion:1,status:'PASS',scope:'LINKED_CITY',checks,downloads:await transfers.finish(),
    selections,layout,dualLayout,shots,external,exceptions,transport:browser.transport}
 await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n')

}catch(e){
 try{console.log('message',await browser.send('Runtime.evaluate',{expression:"document.body.innerText.slice(-700)"}))}catch{}
 await writeFile(join(out,'failure.json'),JSON.stringify({status:'FAIL',checks,downloads:transfers.diagnostics(),message:String(e.message),exceptions,external},null,2)+'\n')
 throw e
}finally{
 if(browser)await browser.close()
 if(host){host.kill();await Promise.race([new Promise(r=>host.once('exit',r)),pause(2000)])}
 await writeFile(join(out,'host-stderr.log'),stderr)
}
