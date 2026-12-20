/** Exercise the actual local Studio and its React extension. Block HTTP outside
 * this Studio, record only synthetic evidence, and never log session headers. */
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,mkdtemp,readFile,readdir,rename,writeFile} from 'node:fs/promises'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {launchStudioBrowser} from './studio_startup.mjs'

const [py,arg,modules,...rest]=process.argv.slice(2)
assert.ok(py&&arg&&modules&&isAbsolute(modules)&&!rest.length,
  'Usage: verify_assistant.mjs PYTHON NEW_EVIDENCE_DIR ABSOLUTE_MODULE_DIR')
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
const checks=[],layout=[],external=[],exceptions=[],screenshots={},files={},history=[]
const pass=label=>{checks.push(label);console.log('ASSISTANT PASS:',label)}
const save=(name,doc)=>writeFile(join(out,name),JSON.stringify(doc,null,2)+'\n',{flag:'wx'})
const questions={
  tr:'Elektrik satış fiyatı %80,1 düşerse?',
  en:'What if the export price drops by 80.1%?',
  de:'Was, wenn der Stromverkaufspreis um 80,1 % fällt?',
}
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
  const submissions=[],solves=[],approved=[],finished=new Set()
  let hold=false,held
  browser=await launchStudioBrowser(executable,out,({method,params:p})=>{
    if(method==='Runtime.exceptionThrown')exceptions.push(p.exceptionDetails.exception?.description??p.exceptionDetails.text)
    if(method==='Network.loadingFinished')finished.add(p.requestId)
    if(method==='Network.requestWillBeSent'||method==='Network.webSocketCreated'){
      const target=p.request?.url??p.url
      if(/^(https?|wss?):/i.test(target)&&new URL(target).origin!==origin)external.push(new URL(target).origin)
    }
    if(method!=='Fetch.requestPaused')return
    const {requestId,request}=p
    const refuse=!request.url.startsWith(origin+'/')
    const endpoint=request.url===origin+'/api/report-answer'
    if(refuse)external.push(new URL(request.url).origin)
    if(endpoint&&p.responseStatusCode){
      // Delay one real response until a second question has completed.
      held={requestId,networkId:p.networkId,status:p.responseStatusCode}
      return
    }
    if(endpoint)submissions.push(JSON.parse(request.postData))
    if(request.url===origin+'/api/report-apply')approved.push(JSON.parse(request.postData))
    if(request.url===origin+'/api/desk'){
      const body=JSON.parse(request.postData)
      if(body.op==='investment')solves.push(body)
    }
    const intercept=endpoint&&hold
    if(intercept)hold=false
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
  async function shot(language){
    // Keep the original scrollbar geometry. A beyond-viewport capture can
    // change wrapping and crop the first rows of a narrow panel.
    const {width:w,height}=await page(()=>({width:innerWidth,
      height:Math.ceil(document.getElementById('report-assistant').getBoundingClientRect().height)+24}))
    await send('Emulation.setDeviceMetricsOverride',{width:w,height,deviceScaleFactor:1,mobile:false})
    await frames()
    await page(()=>{
      const r=document.getElementById('report-assistant').getBoundingClientRect()
      scrollTo({top:r.top+scrollY-12,behavior:'instant'})
    })
    await frames()
    assert.ok(await page(()=>{
      const r=document.getElementById('report-assistant').getBoundingClientRect()
      return r.top>=0&&r.bottom<=innerHeight
    }),'entire assistant visible')
    const name='assistant-'+language+'.png'
    const bytes=Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64')
    assert.equal(bytes.readUInt32BE(0),0x89504e47)
    assert.equal(bytes.readUInt32BE(16),w)
    await writeFile(join(out,name),bytes,{flag:'wx'})
    screenshots[name]=hash(bytes)
    await width(w)
  }
  async function city(name){
    const inbox=await mkdtemp(join(out,'incoming-'))
    const src=join(inbox,'OpenEnviro_Investment.oecity'),dest=join(downloads,name)
    assert.ok(!existsSync(dest)&&!existsSync(src))
    await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:inbox})
    await press('#invest-save')
    await wait(async()=>{
      try{await rename(src,dest);return true}
      catch(error){if(['ENOENT','EBUSY','EPERM','EACCES'].includes(error.code))return false;throw error}
    },'download '+name)
    const raw=await readFile(dest)
    assert.ok(raw.length>0&&raw.length<=1048576)
    files['downloads/'+name]=hash(raw)
    return raw
  }
  const draft=()=>page(()=>Object.fromEntries([...document.querySelectorAll('#investment input[name]')]
    .map(e=>[e.name,e.value])))
  async function locale(language){
    await choose('#lang',language)
    await wait(()=>page(l=>document.getElementById('investment')?.lang===l,language),'language '+language)
  }
  async function state(stress,winner){
    await wait(async()=>{
      const error=await page(()=>document.getElementById('invest-error')?.innerText)
      if(error)throw Error(error)
      return page(([cut,best])=>document.getElementById('invest-stressCut')?.value.replace(',','.')===cut&&
        document.getElementById('invest-regret')?.dataset.share===String(best)&&
        document.getElementById('municipal-actions')?.dataset.focus==='25'&&
        !document.getElementById('invest-calculate')?.disabled,[stress,winner])
    },'fresh ranking '+stress+' / '+winner)
    const actual=await page(()=>({stress:document.getElementById('invest-stressCut').value.replace(',','.'),
      winner:Number(document.getElementById('invest-regret').dataset.share)}))
    history.push(actual)
    assert.equal(solves.length+approved.length,history.length,'Each change must run the solver exactly once')
    if(history.length===2){
      assert.equal(approved.length,1)
      assert.equal(approved[0].confirm,true)
      assert.deepEqual(approved[0].query,submissions.at(-1))
      assert.equal(approved[0].signature,signature)
      assert.match(approved[0].proposed,/^[a-f0-9]{64}$/)
      assert.notEqual(approved[0].proposed,signature)
      return
    }
    assert.equal(solves.at(-1).settings.stress,stress)
    assert.deepEqual(solves.at(-1),{...solves[0],settings:{...solves[0].settings,stress}})
  }
  async function answer(kind,language='tr'){
    return wait(async()=>{
      const result=await page(()=>{
        const el=document.getElementById('ra-answer')
        if(!el)return {error:document.querySelector('#report-assistant [role=alert]')?.innerText}
        return {kind:el.dataset.kind,signature:el.dataset.signature,lang:el.lang,
          copy:el.innerText,status:el.querySelector('[role=status]')?.innerText,
          table:[...el.querySelectorAll('tbody tr')].map(row=>[...row.querySelectorAll('td')].map(cell=>cell.innerText)),
          apply:!!document.getElementById('ra-apply')}
      })
      if(result.error)throw Error(result.error)
      if(!result.kind||result.lang!==language)return false
      assert.equal(result.kind,kind,result.copy)
      assert.ok(result.status?.trim())
      assert.match(result.signature,/^[a-f0-9]{64}$/)
      assert.equal(result.apply,kind==='preview')
      return result
    },kind+' / '+language)
  }
  async function ask(question,kind,language='tr'){
    await edit('#ra-question',question)
    const i=submissions.length
    await key('Enter')
    const result=await answer(kind,language)
    assert.equal(submissions.length,i+1)
    assert.equal(submissions[i].question,question)
    assert.equal(submissions[i].lang,language)
    return result
  }
  const evidence='#ra-evidence > summary'
  async function openEvidence(){
    assert.equal(await page(()=>document.getElementById('ra-evidence')?.open),false)
    await press(evidence)
    await wait(()=>page(()=>document.getElementById('ra-evidence')?.open),'expanded evidence')
    return page(()=>document.getElementById('ra-evidence').innerText)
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
  assert.equal(await page(()=>!!document.querySelector('#desk-investment,#report-assistant')),false)
  await press('#city-approve')
  await press('#desk-investment')
  await wait(()=>ready('#ra-start'),'investment guidance')
  await locale('tr')
  const project=await page(()=>document.getElementById('cityDesk').dataset.project)
  assert.match(project,/^city-[0-9a-f]{20}$/)
  const blank=await draft()
  assert.equal(Object.keys(blank).length,23)
  assert.ok(Object.values(blank).every(v=>v===''))
  assert.ok(await page(()=>document.getElementById('ra-empty')?.innerText.trim()&&!document.getElementById('ra-ask')))
  await press('#ra-start')
  await wait(()=>page(()=>document.activeElement?.id==='invest-horizon'),'missing field focus')
  assert.deepEqual(await draft(),blank)
  assert.equal(submissions.length+solves.length,0)
  await press('#invest-preset')
  await press('#ra-start')
  await wait(()=>page(()=>document.activeElement?.id==='invest-calculate'),'calculation focus')
  await key('Enter')
  await state('80',25)
  pass('blank-guidance')

  const before=await city('before.oecity'),recovery=hash(before)
  const inputs=await draft()
  const decision=await ask('Neden %25 çürütme payı seçildi?','decision')
  assert.match(decision.copy,/155,06/)
  const {signature}=decision
  const {basis,revision}=submissions[0]
  assert.equal(revision,1)
  assert.equal(submissions[0].id,project)
  assert.equal(submissions[0].recovery,recovery)
  assert.equal(submissions[0].focus,25)
  assert.equal(submissions[0].year,2031)
  assert.equal(basis,solves[0].basis)
  assert.match(basis,/^[0-9a-f]{64}$/)
  assert.deepEqual(submissions[0].settings,solves[0].settings)
  await press('#ra-source')
  const source=await answer('source')
  assert.equal(source.signature,signature)
  assert.match(source.copy,/sentetik/i)
  assert.match(source.copy,/saha|ölçüm/i)
  assert.match(await openEvidence(),/oe-investment\/1/)
  pass('decision-and-source')

  for(const [text,kind] of [['80,1 yap','clarify'],['Satış fiyatı %101 düşsün','range'],
    ['Fiyat %80,1’e düşsün','clarify'],['Projeyi bir servise gönder','privacy']]){
    const reply=await ask(text,kind)
    assert.equal(reply.signature,signature)
    assert.deepEqual(await draft(),inputs)
  }
  assert.equal(solves.length,1)
  pass('ambiguous-range-privacy')

  await press('#ra-annual')
  const annual=await answer('annual')
  assert.equal(annual.signature,signature)
  const trace=await openEvidence()
  assert.match(trace,/plans\[share=25\]\.years\[year=2031\]\.diverted/)
  assert.match(trace,/1[.]?125/)
  await press('#ra-jump')
  await wait(()=>page(()=>document.activeElement?.closest('#invest-detail')&&
    document.getElementById('invest-detail').dataset.share==='25'&&
    document.getElementById('invest-detail').dataset.year==='2031'),'annual focus')
  pass('annual-evidence-jump')

  await press('#ra-preview')
  const preview=await answer('preview')
  assert.ok(preview.table.length>0)
  assert.deepEqual(await draft(),inputs)
  await press('#ra-cancel')
  await wait(()=>page(()=>!document.querySelector('#ra-apply,#ra-answer')&&
    document.activeElement?.id==='ra-question'),'cancel and return to the question')
  assert.deepEqual(await draft(),inputs)
  assert.equal(solves.length,1)
  assert.ok(before.equals(await city('cancel.oecity')))
  pass('cancel-keeps-draft')

  const summaries=new Set()
  for(const [language,question] of Object.entries(questions)){
    if(language!=='tr'){
      const previous=submissions.at(-1)
      await locale(language)
      const regenerated=await answer('preview',language)
      assert.equal(regenerated.signature,signature)
      assert.deepEqual(submissions.at(-1),{...previous,lang:language})
    }
    const result=await ask(question,'preview',language)
    const local=n=>language==='en'?String(n):String(n).replace('.',',')
    const pct=n=>language==='tr'?'%'+local(n):local(n)+(language==='de'?' %':'%')
    const price=n=>local(n)+' €/kWh'
    assert.equal(result.signature,signature)
    assert.deepEqual(result.table,[[pct(80),pct(80.1)],[price(.044),price(.04378)],[price(.22),price(.22)],
      [pct(75),pct(75)],[pct(0),pct(0)],[pct(25),pct(0)],[local(155.06)+' €',local(70.68)+' €']])
    summaries.add(result.status)
    const unchanged=Object.fromEntries(Object.entries(solves[0].settings).map(([k,v])=>[k,local(v)]))
    assert.deepEqual(await draft(),unchanged)
    for(const w of [320,768,1280]){
      await width(w)
      if(w===({tr:320,en:1280,de:768})[language])await shot(language)
      const rows=await openEvidence()
      assert.ok(rows.includes('settings.stress')&&rows.includes('sensitivity')&&rows.includes(signature))
      await key('Tab',9)
      await frames()
      const info=await page(()=>{
        const d=document.documentElement,el=document.activeElement,panel=document.getElementById('report-assistant')
        const css=getComputedStyle(el),r=el.getBoundingClientRect()
        const q=document.getElementById('ra-question')
        const label=q.labels?.[0]?.innerText.trim(),help=document.getElementById(q.getAttribute('aria-describedby'))?.innerText
        const visible=r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&
          el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
        return {language:panel.closest('[lang]').lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
          focusVisible:el.id==='ra-jump'&&el.matches(':focus-visible')&&visible&&
            css.outlineStyle!=='none'&&parseFloat(css.outlineWidth)>0,
          live:!!document.querySelector('#ra-answer [role=status]')?.innerText.trim(),labelled:!!label&&!!help,
          panelOverflow:panel.scrollWidth-panel.clientWidth}
      })
      assert.equal(info.width,w)
      assert.equal(info.language,language)
      assert.ok(info.scrollWidth<=info.clientWidth&&info.panelOverflow<=1&&info.focusVisible&&info.live&&info.labelled,
        JSON.stringify(info))
      layout.push(info)
      await press(evidence)
    }
  }
  assert.equal(summaries.size,3)
  assert.equal(approved.length,0)
  assert.equal(solves.length,1)
  pass('localized-price-preview')
  assert.equal(layout.length,9)
  pass('nine-keyboard-layouts')

  await press('#ra-apply')
  await state('80.1',0)
  await wait(()=>page(()=>document.activeElement?.id==='ra-result'&&
    document.querySelector('#ra-result[role=status]')?.innerText.includes('80,1')),'result announcement')
  assert.deepEqual(await draft(),{...inputs,stress:'80,1'})
  assert.equal(await ready('#ra-apply'),false)
  await press('#ra-undo')
  await state('80',25)
  assert.deepEqual(await draft(),inputs)
  await press('#ra-redo')
  await state('80.1',0)
  assert.deepEqual(await draft(),{...inputs,stress:'80,1'})
  assert.ok(before.equals(await city('redo.oecity')))
  await locale('en')
  assert.equal((await draft()).stress,'80.1')
  await locale('tr')
  assert.equal((await draft()).stress,'80,1')
  pass('apply-undo-redo')

  const low=await ask('Satış fiyatı %80,0686 düşsün','preview')
  assert.deepEqual(low.table[5],['%0','%25'])
  assert.equal(low.signature,approved[0].proposed)
  await press('#invest-plans tr[data-share="100"] button')
  await wait(()=>page(()=>document.getElementById('invest-detail')?.dataset.share==='100'&&
    !document.querySelector('#ra-apply,#ra-answer')),'new share invalidates preview')
  await press('#ra-constraint')
  const blocked=await answer('constraint')
  assert.notEqual(blocked.signature,signature)
  const budget=await openEvidence()
  assert.match(budget,/violations\[code=budget\]\.excess = 50000/)
  assert.doesNotMatch(budget,/violations\[code=budget\]\[year=/)
  const high=await ask('Satış fiyatı %80,0687 düşsün','preview')
  assert.deepEqual(high.table[5],['%0','%0'])
  await edit('#invest-stressCut','80')
  await wait(()=>page(()=>!document.querySelector('#ra-apply,#ra-answer,#ra-undo,#ra-redo,#invest-results')),
    'edited draft invalidates approval')
  await press('#invest-calculate')
  await wait(()=>ready('#ra-question'),'new report')
  assert.equal(await ready('#ra-apply'),false)
  assert.equal(approved.length,1)
  // One feasible alternative has no comparison margin. Long operation leaves none.
  await edit('#invest-budget','0')
  await press('#invest-calculate')
  await press('#ra-decision')
  const single=await answer('decision')
  assert.match(single.status,/bir plan uygun/)
  assert.match(single.status,/farkı hesaplanamaz/)
  const noMargin=await openEvidence()
  assert.match(noMargin,/İkinciye fark —/)
  assert.match(noMargin,/sensitivity\[cut=80\]\.gap = null/)
  assert.equal(await page(()=>document.querySelectorAll('#invest-plans tr[data-feasible=true]').length),1)
  await edit('#invest-budget','450000')
  await edit('#invest-horizon','20')
  await press('#invest-calculate')
  await press('#ra-preview')
  const none=await answer('constraint')
  assert.match(none.status,/Uygun seçenek yok/)
  assert.equal(await page(()=>document.getElementById('invest-regret').dataset.share),'none')
  assert.match(await openEvidence(),/violations.*year=/)
  await press('#invest-preset')
  await press('#invest-calculate')
  await wait(()=>ready('#ra-question'),'reset screening')
  pass('stale-context-blocked')

  hold=true
  await press('#ra-preview')
  await wait(()=>held,'delayed local response')
  assert.equal(held.status,200)
  assert.equal(submissions.at(-1).year,2031)
  await choose('#invest-year','2032')
  await wait(()=>page(()=>document.getElementById('invest-detail')?.dataset.year==='2032'),'new year')
  await press('#ra-annual')
  const fresh=await answer('annual')
  assert.equal(submissions.at(-1).year,2032)
  assert.match(fresh.status,/2032/)
  await send('Fetch.continueRequest',{requestId:held.requestId})
  await wait(()=>finished.has(held.networkId),'delivery of the older answer')
  await frames()
  assert.deepEqual(await answer('annual'),fresh)
  assert.equal(approved.length,1)
  assert.deepEqual(await draft(),inputs)
  pass('late-answer-discarded')

  const limits=[]
  for(const language of ['en','de','tr']){
    await locale(language)
    await press('#ra-capacity')
    await answer('capacity',language)
    if(!await page(()=>document.getElementById('ra-limits').open))await press('#ra-limits summary')
    await wait(()=>page(()=>document.getElementById('ra-limits').open),'open limit editor')
    await choose('#ra-field','capacity')
    await edit('#ra-value','3')
    await press('#ra-compare')
    const trial=await answer('preview',language)
    assert.deepEqual(trial.table[0],['15','3'])
    assert.match(trial.status,/2031.*225 t/)
    assert.equal(trial.table[4][1],'—')
    assert.match(await openEvidence(),/3 × 300 = 900 t/)
    assert.equal(approved.length,1)
    for(const w of [320,768,1280]){
      await width(w)
      const measured=await page(()=>{
        const root=document.documentElement, panel=document.getElementById('report-assistant')
        const elements=['ra-field','ra-value','ra-compare','ra-apply'].map(id=>document.getElementById(id))
        return {width:innerWidth,language:panel.closest('[lang]').lang,
          overflow:Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth),
          labelled:elements.slice(0,2).every(e=>!!e.labels?.[0]?.innerText.trim()),
          height:Math.min(...elements.map(e=>e.getBoundingClientRect().height))}
      })
      assert.ok(measured.overflow<=1&&measured.labelled&&measured.height>=44,JSON.stringify(measured))
      limits.push(measured)
    }
    if(language!=='tr')await press('#ra-cancel')
  }
  assert.deepEqual(await draft(),inputs)
  pass('capacity-preview-three-locales')
  await press('#ra-apply')
  async function changed(capacity,stress,winner){
    await wait(()=>page(([v,c,k])=>document.getElementById('invest-capacity')?.value===v&&
      document.getElementById('invest-stressCut')?.value===c&&
      document.getElementById('invest-regret')?.dataset.share===k&&
      !document.getElementById('invest-calculate').disabled,[capacity,stress,winner]),'reviewed limit '+capacity+' / '+stress)
    assert.deepEqual(await draft(),{...inputs,capacity,stress})
  }
  await changed('3','80','0')
  assert.equal(approved.length,2)
  assert.deepEqual(approved[1].query,submissions.at(-1))
  await press('#ra-capacity')
  assert.match((await answer('capacity')).status,/2031.*225 t/)
  assert.match(await openEvidence(),/adCapacity.*225/)
  await ask('Çürütücü girişi = 3,75 t/gün?','preview')
  assert.match((await answer('preview')).status,/Tam kapasite/)
  await press('#ra-cancel')
  await changed('3','80','0')
  pass('capacity-equality-and-cancel')
  await press('#ra-preview')
  await answer('preview')
  await press('#ra-apply')
  await changed('3','80,1','0')
  await press('#ra-undo')
  await changed('3','80','0')
  await press('#ra-undo')
  await changed('15','80','25')
  await press('#ra-redo')
  await changed('3','80','0')
  await press('#ra-redo')
  await changed('3','80,1','0')
  assert.equal(approved.length,3)
  assert.ok(before.equals(await city('capacity.oecity')))
  pass('mixed-history-recomputed')

  assert.deepEqual([...new Set(Object.values(files))],[recovery])
  assert.equal(Object.keys(files).length,4)
  assert.ok(submissions.every(q=>q.recovery===recovery&&q.id===project&&q.basis===basis&&q.revision===1))
  assert.equal(await page(()=>[localStorage,sessionStorage].some(store=>Object.values(store)
    .some(x=>x.includes('80,0686')||x.includes('Projeyi bir servise gönder')))),false)
  pass('unchanged-project-bytes')
  const version=await send('Browser.getVersion')
  assert.deepEqual(external,[])
  assert.deepEqual(exceptions,[])
  pass('no-external-requests-or-exceptions')
  await save('report.json',{schemaVersion:1,status:'PASS',scope:'ASSISTANT_BROWSER',checks,layout,limits,
    project,revision,basis,signature,recovery,screenshots,files,history,browser:version.product,transport:browser.transport,
    externalRequests:external.length,uncaughtExceptions:exceptions.length,humanParticipants:0})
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
