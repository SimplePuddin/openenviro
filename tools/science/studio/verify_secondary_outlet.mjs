/** Exercise the actual local Studio and its React extension. Block HTTP outside
 * this Studio, record only synthetic evidence, and never log session headers. */
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {downloadTracker,completedDownload,verifyReadableSelection} from '../../studios/download_sync.mjs'
import {launchStudioBrowser} from './studio_startup.mjs'
import {checkQuotes} from './quote_browser_checks.mjs'

const [py,arg,modules,...rest]=process.argv.slice(2)
assert.ok(py&&arg&&modules&&isAbsolute(modules)&&!rest.length,
  'Usage: verify_secondary_outlet.mjs PYTHON NEW_EVIDENCE_DIR ABSOLUTE_MODULE_DIR')
const out=resolve(arg),downloads=join(out,'downloads')
await mkdir(out,{recursive:true})
assert.deepEqual(await readdir(out),[],'New evidence directory required')
await mkdir(downloads)
const env=process.env
const candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA]
  .filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),
  '/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
const executable=candidates.find(p=>p&&existsSync(p))
assert.ok(executable,'No Chromium/Chrome/Edge found')
const hash=x=>createHash('sha256').update(x).digest('hex')
const checks=[],layout=[],external=[],exceptions=[],screenshots={},files={},receipts=[],selections=[]
const pass=label=>{checks.push(label);console.log('OUTLET PASS:',label)}
const save=(name,doc)=>writeFile(join(out,name),JSON.stringify(doc,null,2)+'\n',{flag:'wx'})
let browser,host,stdout='',stderr='',hostError
async function wait(probe,label,timeout=90000){
  const stop=Date.now()+timeout
  let notice=Date.now()+4000
  while(Date.now()<stop){
    if(hostError||host.exitCode!==null)throw Error('Scientific host stopped. '+(hostError||stderr))
    if(exceptions.length||external.length)throw Error('Browser exception or external request')
    const value=await probe()
    if(value)return value
    if(Date.now()>notice){console.log('Waiting for',label);notice+=15000}
    await pause(70)
  }
  throw Error('Timeout waiting for '+label)
}

try{
  host=spawn(py,['-B','tools/science/studio/workspace.py','--no-browser','--modules',modules],
    {stdio:['ignore','pipe','pipe'],windowsHide:true})
  host.on('error',e=>hostError=e)
  host.stdout.on('data',x=>stdout=(stdout+x).slice(-4000))
  host.stderr.on('data',x=>stderr=(stderr+x).slice(-4000))
  const url=await wait(()=>stdout.match(/http:\/\/127\.0\.0\.1:\d+\/#[-_A-Za-z0-9]{43}/)?.[0],'loopback host')
  const origin=new URL(url).origin

  const tracker=downloadTracker(),submitted=[],solves=[],finished=new Set()
  const quotes=[],evidence={files:{},downloads:[],selections:[]}
  let hold=false,holdQuote=false,held
  browser=await launchStudioBrowser(executable,out,({method,params:p})=>{
    tracker.observe({method,params:p})
    if(method==='Runtime.exceptionThrown')exceptions.push(p.exceptionDetails.exception?.description??p.exceptionDetails.text)
    if(method==='Network.loadingFinished')finished.add(p.requestId)
    if(method==='Network.requestWillBeSent'||method==='Network.webSocketCreated'){
      const target=p.request?.url??p.url
      if(/^(https?|wss?):/i.test(target)&&new URL(target).origin!==origin)external.push(new URL(target).origin)
    }
    if(method!=='Fetch.requestPaused')return
    const {requestId,request}=p
    const refuse=!request.url.startsWith(origin+'/')

    if(p.responseStatusCode){
      held={requestId,networkId:p.networkId,status:p.responseStatusCode}
      return
    }
    const query=request.url===origin+'/api/desk'?JSON.parse(request.postData):null
    const comparison=query?.op==='secondary-outlet'
    if(comparison)submitted.push(query)
    if(query?.op==='investment')solves.push(query)
    const quote=query?.op==='outlet-quotes'
    if(quote)quotes.push(query)
    const intercept=(comparison&&hold)||(quote&&holdQuote)
    if(intercept){hold=false;holdQuote=false}
    browser.send(refuse?'Fetch.failRequest':'Fetch.continueRequest',refuse?{requestId,errorReason:'BlockedByClient'}:
      intercept?{requestId,interceptResponse:true}:{requestId}).catch(e=>exceptions.push(e.message))
  })
  const send=browser.send
  async function page(fn,param=null){
    const result=await send('Runtime.evaluate',{expression:'('+fn.toString()+')('+JSON.stringify(param)+')',
      returnByValue:true,awaitPromise:true})
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text)
    return result.result?.value
  }
  const frames=()=>page(async()=>{
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  })
  const ready=selector=>page(s=>{
    const el=document.querySelector(s)
    return !!(el&&!el.disabled&&!el.closest('[inert],[aria-busy="true"]')&&el.getClientRects().length)
  },selector)
  async function focus(selector){
    await wait(()=>ready(selector),selector)
    assert.ok(await page(s=>{
      const el=document.querySelector(s)
      el.focus()
      return document.activeElement===el
    },selector),selector)
  }
  async function key(key,virtual=13){
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',
      {type,key,code:key,windowsVirtualKeyCode:virtual,nativeVirtualKeyCode:virtual,...(virtual===13&&type==='keyDown'?{text:'\r'}:{})})
  }
  async function press(selector){
    await focus(selector)
    await key('Enter')
  }
  async function edit(selector,text){
    await focus(selector)
    await page(s=>document.querySelector(s).select(),selector)
    await send('Input.insertText',{text})
    await wait(()=>page(([s,v])=>document.querySelector(s)?.value===v,[selector,text]),'edit '+selector)
  }
  async function choose(selector,value){
    await wait(()=>ready(selector),selector)
    await page(([s,v])=>{
      const control=document.querySelector(s)
      control.value=v
      if(control.value!==v)throw Error('Missing choice in '+s)
      control.dispatchEvent(new Event('change',{bubbles:true}))
    },[selector,value])
  }
  async function width(w){
    await send('Emulation.setDeviceMetricsOverride',{width:w,height:940,deviceScaleFactor:1,mobile:false})
    await wait(()=>page(v=>innerWidth===v,w),'viewport '+w)
    await frames()
  }
  async function shot(language,quote=false){
    const panel=quote?'fq-panel':'so-panel'
    // Keep the original scrollbar geometry. A beyond-viewport capture can
    // change wrapping and crop the first rows of a narrow panel.
    const {width:w,height}=await page(id=>({width:innerWidth,
      height:Math.ceil(document.getElementById(id).getBoundingClientRect().height)+40}),panel)
    await send('Emulation.setDeviceMetricsOverride',{width:w,height,deviceScaleFactor:1,mobile:false})
    await frames()
    await page(id=>{
      const r=document.getElementById(id).getBoundingClientRect()
      scrollTo({top:r.top+scrollY-20,behavior:'instant'})
    },panel)
    await frames()
    assert.ok(await page(id=>{
      const r=document.getElementById(id).getBoundingClientRect()
      return r.top>=0&&r.bottom<=innerHeight
    },panel),'entire panel visible')
    const name=(quote?'quote-':'outlet-')+language+'.png'
    const bytes=Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64')
    assert.equal(bytes.readUInt32BE(0),0x89504e47)
    assert.equal(bytes.readUInt32BE(16),w)
    await writeFile(join(out,quote?'quotes':'',name),bytes,{flag:'wx'})
    const captures=quote?evidence.files:screenshots
    captures[name]=hash(bytes)
    await width(w)
  }
  // Separate inboxes prevent a previous download from satisfying this check.
  async function download(selector,expected,name,quote=false){
    const dir=await mkdtemp(join(out,'incoming-')),path=join(dir,expected)
    await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir})
    await press(selector)
    const {bytes,receipt}=await completedDownload(tracker,expected,path,{timeout:30000})
    const file=quote?name:'downloads/'+name
    assert.ok(bytes.length<=4*1024*1024)
    await writeFile(join(out,quote?'quotes':'',file),bytes,{flag:'wx'})
    const target=quote?evidence:{downloads:receipts,files}
    target.downloads.push({file,...receipt})
    target.files[file]=hash(bytes)
    return {bytes,path}
  }
  const city=name=>download('#invest-save','OpenEnviro_Investment.oecity',name)
  const report=name=>download('#so-export','OpenEnviro_Outlet.json',name)

  async function restore({path,bytes},label,records=selections){
    await wait(()=>ready('#so-restore'),'file restore input')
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
      records.push({label,...receipt})
    }finally{await send('Runtime.releaseObject',{objectId})}
    const {root}=await send('DOM.getDocument')
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#so-restore'})
    assert.ok(nodeId)
    assert.deepEqual(await readFile(path),bytes)
    await send('DOM.setFileInputFiles',{nodeId,files:[path]})
  }
  async function expand(id){
    if(!await page(s=>document.querySelector(s).open,id))await press(id+' > summary')
    await wait(()=>page(s=>document.querySelector(s).open,id),id+' expanded')
    if(id==='#so-panel')await wait(()=>ready('#so-stream'),'outlet form')
  }
  async function selectShare(share){
    await press('#invest-plans tr[data-share="'+share+'"] button')
    await wait(()=>page(s=>document.getElementById('invest-detail')?.dataset.share===String(s),share),'focus '+share)
    await expand('#so-panel')
  }
  async function load(stream,limit){
    await press('#invest-preset')
    await expand('#invest-advanced')
    await edit('#invest-'+stream+'Limit',limit)
    assert.equal(await page(()=>!!document.getElementById('so-panel')),false)
    await press('#invest-calculate')
    await wait(()=>ready('#so-panel > summary'),'new investment ranking')
    await selectShare(25)
  }
  async function locale(language){
    await choose('#lang',language)
    await wait(()=>page(l=>document.getElementById('investment')?.lang===l,language),'language '+language)
  }
  for(const domain of ['Page','DOM','Network','Runtime'])await send(domain+'.enable')
  await send('Fetch.enable',{patterns:[{urlPattern:'http*',requestStage:'Request'}]})
  await width(1280)
  const nav=await send('Page.navigate',{url})
  assert.ok(!nav.errorText,nav.errorText)
  await wait(async()=>{
    try{return await page(()=>document.documentElement?.dataset.ready==='true')}
    catch(error){
      if(/Execution context was destroyed|Cannot find context/.test(error.message))return false
      throw error
    }
  },'Studio initialization')
  await press('#deskOpen')
  await press('#city-compost-example')
  await wait(()=>ready('#city-approve'),'synthetic preview')
  assert.equal(await page(()=>!!document.querySelector('#desk-investment,#so-panel')),false)
  await press('#city-approve')
  await press('#desk-investment')
  await wait(()=>ready('#ra-start'),'investment guidance')
  await locale('tr')
  const project=await page(()=>document.getElementById('cityDesk').dataset.project)
  assert.match(project,/^city-[0-9a-f]{20}$/)
  await load('cake','400')
  assert.equal(solves.length,1)
  const {revision,basis,settings}=solves[0]
  const before=await city('before.oecity'),recovery=hash(before.bytes)
  assert.equal(revision,1)
  assert.match(basis,/^[0-9a-f]{64}$/)
  assert.equal(settings.cakeLimit,'400')
  assert.equal(settings.liquidLimit,'3000')
  pass('approved-project-keyboard')

  const cake={stream:'cake',destination:'Örnek tesis B',treatment:'Kapalı kompostlama',
    source:'Öğretim senaryosu · 2031',capacity:'100',price:'15'}
  const liquid={...cake,stream:'liquid',destination:'Örnek tesis C',treatment:'Atıksu arıtımı'}
  const value=id=>page(id=>document.getElementById(id).value,id)
  const absent=async()=>assert.equal(await page(()=>!!document.querySelector('#so-result,#so-export')),false)
  async function invalid(){
    await wait(()=>page(()=>document.getElementById('so-error')?.innerText.trim()),'visible error',15000)
    await absent()
  }
  async function fill(spec){
    await choose('#so-stream',spec.stream)
    for(const field of ['destination','treatment','source','capacity','price'])await edit('#so-'+field,spec[field])
  }
  function near(actual,expected){
    assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<1e-7,actual+' != '+expected)
  }
  function verify(file,outlet){
    const r=JSON.parse(file.bytes)
    assert.equal(r.schema,'oe-secondary-outlet/1')
    assert.deepEqual(r.outlet,outlet)
    assert.equal(r.id,project)
    assert.equal(r.revision,revision)
    assert.equal(r.basis,basis)
    assert.equal(r.recovery,recovery)
    assert.equal(r.focus,25)
    assert.equal(r.projectWritten,false)
    assert.equal(r.externalAcceptance,'NOT_ASSERTED')
    assert.equal(r.scenario,'SYNTHETIC_SCREENING')
    assert.deepEqual(r.settings,solves.at(-1).settings)
    assert.deepEqual([r.firstYear,r.endYear,r.years.length],[2031,2040,10])
    assert.deepEqual(r.plans.map(p=>p.share),[0,25,50,75,100])
    const mass=outlet.stream==='cake'?471.87882618578124:605.0153047431248
    const primary=Number(r.settings[outlet.stream+'Limit'])
    const secondary=Math.min(mass-primary,Number(outlet.capacity))
    const unserved=mass-primary-secondary
    assert.deepEqual(r.before,{base:0,stress:0,regret:0})
    assert.deepEqual(r.winners,{base:unserved===0?25:0,stress:0,regret:0})
    const plan=r.plans[1]
    assert.equal(plan.wasFeasible,false)
    assert.equal(plan.feasible,unserved===0)
    for(const [i,y] of r.years.entries()){
      assert.equal(y.year,2031+i)
      near(y.generated,mass)
      near(y.primary,primary)
      near(y.secondary,secondary)
      near(y.unserved,unserved)
      near(y.charge,secondary*15)
      near(y.adjustment,secondary*(15-5))
      near(y.pvAdjustment,y.adjustment/1.05**(i+1))
    }
    for(const field of ['generated','primary','secondary','unserved','pvAdjustment'])
      near(plan[field],r.years.reduce((sum,y)=>sum+y[field],0))
    for(const p of r.plans){
      near(p.generated,p.primary+p.secondary+p.unserved)
      assert.equal(p.feasible,p.violations.length===0)
      for(const k of ['base','stress','regret']){
        if(p.feasible)assert.ok(Number.isFinite(p[k]))
        else assert.equal(p[k],null)
        if(!p.feasible)assert.notEqual(r.winners[k],p.share)
      }
    }
    if(unserved>0){
      const gap=plan.violations.find(v=>v.code===outlet.stream)
      assert.equal(gap.year,2031)
      near(gap.excess,unserved)
    }
    return r
  }
  async function run(outlet){
    const n=submitted.length
    await press('#so-run')
    const result=await wait(()=>page(()=>{
      const error=document.getElementById('so-error')?.innerText
      if(error)throw Error(error)
      const root=document.getElementById('so-result')
      return root&&{focus:root.dataset.focus,text:root.textContent,
        rows:[...document.querySelectorAll('#so-plans tbody tr')].map(row=>({...row.dataset})),
        years:[...document.querySelectorAll('#so-years tbody tr')].map(row=>Number(row.dataset.year))}
    }),'secondary outlet result')
    assert.equal(submitted.length,n+1)
    assert.deepEqual(submitted.at(-1),{...solves.at(-1),op:'secondary-outlet',focus:25,recovery,outlet})
    assert.equal(result.focus,'25')
    assert.deepEqual(result.rows.map(x=>Number(x.share)),[0,25,50,75,100])
    assert.equal(result.rows[1].wasFeasible,'false')
    assert.equal(result.rows[1].feasible,String(outlet.capacity==='100'))
    assert.deepEqual(result.years,Array.from({length:10},(_,i)=>2031+i))
    assert.ok(result.text.includes(outlet.source))
    await wait(()=>ready('#so-export'),'export')
  }
  await absent()
  assert.equal(await value('so-stream'),'cake')
  for(const field of ['destination','treatment','source','capacity','price'])
    assert.equal(await value('so-'+field),'')
  for(const field of ['destination','treatment','capacity','price'])await edit('#so-'+field,cake[field])
  await press('#so-run')
  await invalid()
  await edit('#so-source',cake.source)
  await edit('#so-price','1,2.3')
  await press('#so-run')
  await invalid()
  assert.equal(submitted.length,0)
  pass('missing-source-invalid-rate')
  await edit('#so-price',cake.price)
  await run(cake)
  const first=await report('cake.json')
  const original=verify(first,cake)
  pass('cake-five-plan-recovery')

  async function ledger(language){
    const selector='#so-result details > summary'
    await press(selector)
    await wait(()=>page(()=>document.getElementById('so-years').closest('details').open),'annual table')
    await frames()
    const rendered=await page(()=>[...document.querySelectorAll('#so-years tbody tr')].map(row=>{
      if(!row.getClientRects().length)throw Error('Hidden annual row')
      return [...row.cells].map(cell=>cell.innerText.trim())
    }))
    const format=new Intl.NumberFormat(language,{maximumFractionDigits:3})
    const columns=['generated','primary','secondary','unserved','charge','adjustment','pvAdjustment']
    assert.deepEqual(rendered,original.years.map(y=>[String(y.year),...columns.map(k=>format.format(y[k]))]))
    await press(selector)
    await wait(()=>page(()=>!document.getElementById('so-years').closest('details').open),'annual table closed')
  }
  const headings=new Set()
  for(const language of ['en','de','tr']){
    await locale(language)
    await expand('#so-panel')
    await absent()
    await fill(cake)
    await run(cake)
    await ledger(language)
    headings.add(await page(()=>document.querySelector('#so-panel > summary').innerText.trim()))
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#so-price')
      await key('Tab',9)
      await frames()
      const info=await page(()=>{
        const root=document.documentElement,panel=document.getElementById('so-panel')
        const inputs=['stream','destination','treatment','source','capacity','price','restore']
          .map(k=>document.getElementById('so-'+k))
        const controls=inputs.concat(['run','clear','export'].map(k=>document.getElementById('so-'+k)))
        return {language:panel.closest('[lang]').lang,width:innerWidth,
          overflow:Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth),
          labelled:inputs.every(el=>!!el.labels?.[0]?.innerText.trim()),
          height:Math.min(...controls.map(el=>el.getBoundingClientRect().height)),
          keyboard:panel.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')}
      })
      assert.ok(info.language===language&&info.width===w&&info.overflow<=1&&info.labelled&&info.height>=44&&info.keyboard,
        JSON.stringify(info))
      layout.push(info)
    }
  }
  assert.equal(headings.size,3)
  await page(()=>document.activeElement.blur())
  await shot('tr')
  pass('nine-localized-layouts')
  await edit('#so-capacity','50')
  await absent()
  const capped={...cake,capacity:'50'}
  await run(capped)
  const unservedReport=verify(await report('unserved.json'),capped)
  pass('unserved-exclusion')

  async function importOnly(file,label){
    const count=submitted.length
    await press('#so-clear')
    await absent()
    assert.equal(await value('so-source'),'')
    await restore(file,label)
    await wait(async()=>await value('so-source')===cake.source,'restored source',15000)
    assert.equal(await value('so-capacity'),cake.capacity)
    assert.equal(submitted.length,count)
    await absent()
  }
  await importOnly(first,'original')
  const altered=structuredClone(original)
  altered.plans[1].base=-123
  altered.years[0].secondary=9999
  const bytes=Buffer.from(JSON.stringify(altered))
  const path=join(out,'changed-results.json')
  await writeFile(path,bytes,{flag:'wx'})
  await importOnly({path,bytes},'changed-results')
  await run(cake)
  const replay=await report('replay.json')
  assert.deepEqual(verify(replay,cake),original)
  assert.ok(first.bytes.equals(replay.bytes))
  pass('explicit-recalculation')
  await selectShare(50)
  await absent()
  await restore(first,'other-share')
  await invalid()
  pass('different-focus-refused')

  await selectShare(25)
  await fill(cake)
  hold=true
  await press('#so-run')
  await wait(()=>held,'real response delayed')
  assert.equal(held.status,200)
  await selectShare(0)
  await send('Fetch.continueRequest',{requestId:held.requestId})
  await wait(()=>finished.has(held.networkId),'late delivery')
  await frames()
  await absent()
  assert.equal(await value('so-source'),'')
  pass('late-reply-discarded')

  await load('liquid','550')
  assert.equal(solves.length,2)
  assert.equal(solves[1].settings.cakeLimit,'2000')
  assert.equal(solves[1].settings.liquidLimit,'550')
  await fill(liquid)
  await run(liquid)
  const liquidReport=verify(await report('liquid.json'),liquid)
  pass('liquid-cost-replacement')

  const record=await checkQuotes({dir:join(out,'quotes'),evidence,quotes,solves,hash,cake,original,liquidReport,unservedReport,
    page,wait,ready,frames,press,edit,expand,value,load,fill,run,selectShare,locale,width,focus,key,near,
    shot:()=>shot('tr',true),
    download:name=>download('#fq-export','OpenEnviro_Quotes.json',name,true),
    restore:(file,label)=>restore(file,label,evidence.selections),
    delay:()=>{held=null;holdQuote=true},
    release:async()=>{
      await wait(()=>held,'real quote response delayed')
      assert.equal(held.status,200)
      await selectShare(0)
      await send('Fetch.continueRequest',{requestId:held.requestId})
      await wait(()=>finished.has(held.networkId),'late quote delivery')
      await frames()
    },
  })
  assert.ok(before.bytes.equals((await city('after.oecity')).bytes))
  tracker.finish()
  assert.equal(receipts.length,6)
  assert.equal(new Set(receipts.map(r=>r.guid)).size,6)
  assert.equal(selections.length,3)
  assert.deepEqual(selections.map(r=>r.sha256),[hash(first.bytes),hash(bytes),hash(first.bytes)])
  assert.equal(await page(source=>[localStorage,sessionStorage].some(store=>Object.values(store).some(x=>x.includes(source))),cake.source),false)
  pass('unchanged-project-bytes')
  const version=await send('Browser.getVersion')
  assert.deepEqual(external,[])
  assert.deepEqual(exceptions,[])
  pass('no-external-requests-or-exceptions')
  assert.equal(new Set([...receipts,...evidence.downloads].map(r=>r.guid)).size,10)
  console.log('QUOTE PASS: private-and-read-only')
  record.checks.push('private-and-read-only')
  await save('quotes/report.json',{schemaVersion:1,status:'PASS',scope:'OUTLET_QUOTES_BROWSER',
    project,revision,basis,recovery,...record,...evidence})
  await save('report.json',{schemaVersion:1,status:'PASS',scope:'SECONDARY_OUTLET_BROWSER',checks,layout,
    project,revision,basis,recovery,screenshots,files,downloads:receipts,selections,browser:version.product,
    transport:browser.transport,externalRequests:external.length,uncaughtExceptions:exceptions.length,humanParticipants:0})
}catch(error){
  const screen=browser&&await browser.send('Page.captureScreenshot',{format:'png'}).catch(()=>null)
  if(screen?.data)await writeFile(join(out,'failure.png'),Buffer.from(screen.data,'base64'))
  await save('failure.json',{status:'FAIL',checks,message:error.message,external,exceptions})
  throw error
}finally{
  if(browser)await browser.close()
  if(host&&host.exitCode===null){
    host.kill()
    await Promise.race([new Promise(r=>host.once('exit',r)),pause(2000)])
  }
  await writeFile(join(out,'host-stderr.log'),stderr)
}
