/** Check capacity shortfalls, reviewed quotes and private input replay
 * in the real offline Studio. Never persist request headers or live city data. */
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {verifyReadableSelection} from '../../studios/download_sync.mjs'
import {studioDownloads} from './studio_downloads.mjs'
import {launchStudioBrowser} from './studio_startup.mjs'

const [py,arg,modules,...rest]=process.argv.slice(2)
const brief=rest.length===1&&rest[0]==='--brief'
const regret=rest.length===1&&rest[0]==='--regret'
const timing=rest.length===1&&rest[0]==='--timing'
const term=brief||regret||timing||rest.length===1&&rest[0]==='--term'
const reservation=term||rest.length===1&&rest[0]==='--reservation'
assert.ok(py&&arg&&modules&&isAbsolute(modules)&&(!rest.length||reservation),
  'Usage: verify_outlet_needs.mjs PYTHON NEW_EVIDENCE_DIR ABSOLUTE_MODULE_DIR [--reservation|--term|--timing|--regret|--brief]')
const out=resolve(arg)
await mkdir(out,{recursive:true})
assert.deepEqual(await readdir(out),[],'New evidence directory required')
const transfers=await studioDownloads(out,downloadPath=>
  browser.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath}))
const {downloads}=transfers
const env=process.env
const candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA]
  .filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),
  '/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
const executable=candidates.find(p=>p&&existsSync(p))
assert.ok(executable,'No Chromium/Chrome/Edge found')
const hash=x=>createHash('sha256').update(x).digest('hex')
const checks=[],layout=[],external=[],exceptions=[],screenshots={},files={},selections=[]
const pass=label=>{checks.push(label);console.log(brief?'BRIEF BROWSER PASS:':regret?'REGRET BROWSER PASS:':timing?'TIMING BROWSER PASS:':term?'TERM BROWSER PASS:':reservation?'RESERVATION BROWSER PASS:':'NEEDS PASS:',label)}
const save=(name,doc)=>writeFile(join(out,name),JSON.stringify(doc,null,2)+'\n',{flag:'wx'})
let browser,host,stdout='',stderr='',hostError
function checkSession(){
  if(hostError||host.exitCode!==null)throw Error('Scientific host stopped.')
  if(exceptions.length||external.length)throw Error('Browser exception or external request')
}
async function wait(probe,label,timeout=90000){
  const stop=Date.now()+timeout
  let notice=Date.now()+4000
  while(Date.now()<stop){
    checkSession()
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
  const requests=[],solves=[],finished=new Set()
  let hold=false,held
  const ledgerProof={selections:[],results:[],layout:[]}
  browser=await launchStudioBrowser(executable,out,event=>{
    transfers.observe(event)
    const {method,params:p}=event
    if(method==='Runtime.exceptionThrown')exceptions.push(p.exceptionDetails.exception?.description??p.exceptionDetails.text)
    if(method==='Network.loadingFinished')finished.add(p.requestId)
    if(method==='Network.requestWillBeSent'||method==='Network.webSocketCreated'){
      const target=p.request?.url??p.url
      if(/^(https?|wss?):/i.test(target)&&new URL(target).origin!==origin)external.push(new URL(target).origin)
    }
    if(method!=='Fetch.requestPaused')return
    const {requestId,request}=p
    const refuse=!request.url.startsWith(origin+'/')
    if(refuse)external.push(new URL(request.url).origin)
    if(p.responseStatusCode){
      held={requestId,networkId:p.networkId,status:p.responseStatusCode}
      return
    }
    const q=request.url===origin+'/api/desk'?JSON.parse(request.postData):null
    if(q?.op==='investment')solves.push(q)
    if(['outlet-check','outlet-brief','outlet-regret','outlet-timing','outlet-term','outlet-reservation','outlet-needs','outlet-ranges','outlet-quotes','secondary-outlet'].includes(q?.op))requests.push(q)
    const intercept=hold&&q?.op===(typeof hold==='string'?hold:brief?'outlet-brief':regret?'outlet-regret':timing?'outlet-timing':term?'outlet-term':reservation?'outlet-reservation':'outlet-needs')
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
  async function shot(language,targetId,prefix){
    const target=targetId||(brief?'ob-panel':regret?'og-panel':timing?'oy-panel':term?'ot-panel':reservation?'or-panel':'on-panel')
    // Keep the original scrollbar geometry. A beyond-viewport capture can
    // change wrapping and crop the first rows of a narrow panel.
    const {width:w,height}=await page(id=>({width:innerWidth,
      height:Math.ceil(document.getElementById(id).getBoundingClientRect().height)+24}),target)
    await send('Emulation.setDeviceMetricsOverride',{width:w,height,deviceScaleFactor:1,mobile:false})
    await frames()
    await page(id=>{
      const r=document.getElementById(id).getBoundingClientRect()
      scrollTo({top:r.top+scrollY-12,behavior:'instant'})
    },target)
    await frames()
    assert.ok(await page(id=>{
      const r=document.getElementById(id).getBoundingClientRect()
      return r.top>=0&&r.bottom<=innerHeight
    },target),'entire panel visible')
    const name=(prefix||(brief?'brief-':regret?'regret-':timing?'timing-':term?'term-':reservation?'reservation-':'needs-'))+language+'.png'
    const bytes=Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64')
    assert.equal(bytes.readUInt32BE(0),0x89504e47)
    assert.equal(bytes.readUInt32BE(16),w)
    await writeFile(join(out,name),bytes,{flag:'wx'})
    screenshots[name]=hash(bytes)
    await width(w)
  }
  async function download(selector,filename,name){
    const bytes=await transfers.capture(()=>press(selector),filename,name,{timeout:60000,check:checkSession})
    assert.ok(bytes.length>0&&bytes.length<=1048576)
    files['downloads/'+name]=hash(bytes)
    return {path:join(downloads,name),bytes}
  }
  const city=name=>download('#invest-save','OpenEnviro_Investment.oecity',name)
  const report=name=>download('#on-export','OpenEnviro_Outlet_Needs.json',name)
  async function restore({path,bytes},label,selector=term?'#ot-file':reservation?'#or-file':'#on-file',receipts=selections){
    await wait(()=>ready(selector),'file restore input')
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
      receipts.push({label,...receipt})
    }finally{await send('Runtime.releaseObject',{objectId})}
    const {root}=await send('DOM.getDocument')
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector})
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
  assert.equal(await page(()=>!!document.querySelector('#desk-investment,#so-panel,#qr-panel,#on-panel')),false)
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
    source:'Öğretim senaryosu · 2031',capacity:'50',price:'15'}
  const freight={gate:'9',km:'30',rate:'0.1',source:'Örnek tarife B · 2031'}
  const ranges={priceMin:'12.5',priceMax:'120',kmMin:'10',kmMax:'1000',source:'Örnek aralık · 2031'}
  const value=id=>page(id=>document.getElementById(id).value,id)
  const absent=async(selector='#on-comparison,#on-export')=>assert.equal(await page(s=>!!document.querySelector(s),selector),false)
  async function fill(prefix,terms,language='tr'){
    for(const [field,v] of Object.entries(terms)){
      const selector='#'+prefix+'-'+field
      if(field==='stream')await choose(selector,v)
      else await edit(selector,language==='en'?v:v.replace('.',','))
    }
  }
  async function run(prefix,expected){
    const n=requests.length
    await absent('#'+prefix+'-result')
    await press('#'+prefix+'-run')
    const result=await wait(()=>page(key=>{
      const error=document.getElementById(key+'-error')?.innerText
      if(error)throw Error(error)
      const result=document.getElementById(key+'-result')
      return result&&result.getClientRects().length&&{...result.dataset}
    },prefix),prefix+' calculation')
    await wait(()=>ready('#'+prefix+'-export'),prefix+' export')
    assert.equal(requests.length,n+1)
    assert.deepEqual(requests.at(-1),{...solves[0],focus:25,recovery,...expected})
    assert.equal(result.focus,String(expected.focus))
    return result
  }
  const source='Örnek kapasite · 2031'
  const review={capacity:'71.878827',source}
  const below={capacity:'71.878826',source}
  const short=71.87882618578124
  const exposure=short*Array.from({length:10},(_,i)=>1/1.05**(i+1)).reduce((a,b)=>a+b)
  const shares=[0,25,50,75,100]
  const minima=['0','71.878827','543.757653','1015.636479','1487.515305']
  const data=selector=>page(s=>({...document.querySelector(s).dataset}),selector)
  function near(n,v,tolerance=1e-9){
    assert.ok(Number.isFinite(n)&&Math.abs(n-v)<tolerance,n+' != '+v)
  }
  const local=(s,language)=>language==='en'?s:s.replace('.',',')
  async function needs(id,proposal,focus=25){
    const count=requests.length
    const result=proposal?'on-comparison':'on-result'
    await absent('#'+result)
    await press('#on-'+id)
    await wait(()=>page(key=>{
      const error=document.getElementById('on-error')?.innerText.trim()
      if(error)throw Error(error)
      return document.getElementById(key)?.getClientRects().length
    },result),result)
    assert.equal(requests.length,count+1)
    assert.deepEqual(requests.at(-1),{...solves[0],op:'outlet-needs',focus,recovery,outlet:cake,freight,ranges,review:proposal})
    if(proposal)await wait(()=>ready('#on-export'),'capacity export')
    return data('#'+result)
  }
  async function diagnose(language='tr',focus=25){
    await expand('#so-panel')
    await fill('so',cake,language)
    await run('so',{op:'secondary-outlet',outlet:cake,focus})
    await expand('#fq-panel')
    await fill('fq',freight,language)
    await run('fq',{op:'outlet-quotes',outlet:cake,freight,focus})
    await expand('#qr-panel')
    await absent('#on-panel')
    await fill('qr',ranges,language)
    const r=await run('qr',{op:'outlet-ranges',outlet:cake,freight,ranges,focus})
    assert.equal(r.preferred,'excluded')
    assert.deepEqual([r.deltaMin,r.deltaMax],[undefined,undefined])
    await wait(()=>ready('#on-panel > summary'),'capacity diagnostics')
    await expand('#on-panel')
    await needs('run',null,focus)
    await absent()
    assert.equal(await value('on-capacity'),'')
    assert.equal(await value('on-source'),'')
    for(const [i,share] of shares.entries()){
      const row=await data('#on-plan-'+share)
      const required=Math.max(0,471.87882618578124*i-400)
      near(Number(row.required),required)
      near(Number(row.extra),Math.max(0,required-50))
      assert.equal(row.minimum,minima[i])
      assert.equal(row.shortYears,i?'10':'0')
      assert.deepEqual([row.firstYear,row.peakYear],i?['2031','2031']:['',''])
      const bar=await page(k=>{
        const svg=document.querySelector('#on-plan-'+k+' svg')
        return svg?.getClientRects().length&&['gap','covered'].map(cls=>
          Number(svg.querySelector('rect.on-'+cls).getAttribute('width')))
      },share)
      const scale=1000/(471.87882618578124*4-400)
      near(bar[0],scale*required)
      near(bar[1],scale*Math.min(required,50))
    }
  }
  async function ledger(stage,language){
    const selector='#on-'+stage+'-25 details'
    await expand(selector)
    const rows=await page(s=>[...document.querySelectorAll(s+' tbody tr')]
      .map(row=>[...row.cells].map(cell=>cell.innerText.trim())),selector)
    const fmt=new Intl.NumberFormat(language,{maximumSignificantDigits:13})
    const expected=[471.87882618578124,short,short-50]
    if(stage==='after')expected.push(0)
    assert.equal(rows.length,10)
    for(const [i,row] of rows.entries())
      assert.deepEqual(row,[String(2031+i),...expected.map(fmt.format)])
    await press(selector+' > summary')
  }
  async function copy(share,language='tr'){
    const count=requests.length
    await press('#on-use-'+share)
    await absent()
    const expected=minima[shares.indexOf(share)]
    assert.equal(await value('on-capacity'),local(expected,language))
    assert.equal(await value('on-source'),'')
    assert.equal(requests.length,count)
    return expected
  }
  async function compare(language='tr'){
    await copy(25,language)
    await edit('#on-source',source)
    const d=await needs('compare',review)
    assert.deepEqual([d.focus,d.preferred,d.eligible],['25','mixed','true'])
    near(Number(d.remaining),0)
    near(Number(d.deltaMin),-110*exposure,1e-7)
    near(Number(d.deltaMax),96.5*exposure,1e-7)
    const text=await page(()=>document.getElementById('on-comparison').innerText)
    assert.ok(text.includes(source))
    assert.equal(await value('so-capacity'),'50')
    assert.equal((await data('#qr-result')).preferred,'excluded')
  }

  function checkStudy(r,capacity){
    const valid=Number(capacity)>=short
    const d=r.quotes.delivered
    assert.equal(r.schema,'oe-outlet-ranges/1')
    assert.equal(r.projectWritten,false)
    assert.equal(r.externalAcceptance,'NOT_ASSERTED')
    assert.deepEqual([r.ranges,r.quotes.freight,d.outlet],[ranges,freight,{...cake,capacity}])
    assert.deepEqual([d.id,d.revision,d.basis,d.recovery,d.focus,d.settings],
      [project,revision,basis,recovery,25,settings])
    assert.equal(d.plans[1].feasible,valid)
    assert.equal(r.preferred,valid?'mixed':'excluded')
    assert.deepEqual(d.plans.map(p=>p.share),shares)
    assert.deepEqual(d.plans[4].violations.find(v=>v.code==='budget'),{code:'budget',year:null,excess:50000})
    if(valid){
      near(r.discountedWetT,exposure)
      near(r.deltaMin,-110*exposure,1e-7)
      near(r.deltaMax,96.5*exposure,1e-7)
    }else{
      assert.deepEqual([r.deltaMin,r.deltaMax,d.plans[1].base,d.plans[1].stress,d.plans[1].regret],
        [null,null,null,null,null])
      assert.equal(d.plans[1].violations[0].year,2031)
      near(d.plans[1].violations[0].excess,short-Number(capacity),1e-12)
    }
    const high={base:0,stress:0,regret:0}
    for(const axis of ['price','distance']){
      assert.deepEqual(r[axis].low,valid?{...high,base:25}:high)
      assert.deepEqual(r[axis].high,high)
      assert.equal(r[axis].switches.length,valid?1:0)
      if(!valid)continue
      const row=r[axis].switches[0]
      assert.deepEqual([row.criterion,row.before,row.atWinner,row.after],['base',25,0,0])
      near(row.at,axis==='price'?104.17723904724036:951.7723904724036)
    }
  }
  function readReport(file,proposal){
    const result=JSON.parse(file.bytes)
    assert.equal(result.schema,'oe-outlet-needs/1')
    assert.equal(result.projectWritten,false)
    assert.equal(result.externalAcceptance,'NOT_ASSERTED')
    assert.deepEqual(result.review,proposal)
    checkStudy(result.baseline,cake.capacity)
    checkStudy(result.proposed,proposal.capacity)
    assert.deepEqual(result.plans.map(p=>p.share),shares)
    for(const [i,p] of result.plans.entries()){
      const generated=471.87882618578124*i
      const required=Math.max(0,generated-400)
      const extra=Math.max(0,required-50)
      const remaining=Math.max(0,required-Number(proposal.capacity))
      near(p.required,required)
      near(p.extra,extra)
      near(p.remaining,remaining,1e-12)
      assert.equal(p.minimum,minima[i])
      assert.deepEqual([p.firstYear,p.peakYear,p.shortYears,p.firstRemaining],
        [extra?2031:null,required?2031:null,extra?10:0,remaining?2031:null])
      assert.equal(p.years.length,10)
      for(const [j,row] of p.years.entries()){
        assert.equal(row.year,2031+j)
        near(row.generated,generated)
        near(row.required,required)
        near(row.shortfall,extra)
        near(row.remaining,remaining,1e-12)
      }
    }
    return result
  }
  if(reservation){
    const verifier=brief?(await import('./verify_brief.mjs')).verifyBrief:
      regret?(await import('./verify_regret.mjs')).verifyRegret:
      timing?(await import('./verify_timing.mjs')).verifyTiming:
      term?(await import('./verify_term.mjs')).verifyTerm:
      (await import('./verify_reservation.mjs')).verifyReservation
    await verifier({send,choose,diagnose,compare,requests,solves,cake,freight,ranges,review,local,absent,press,edit,
      page,wait,ready,value,focus,key,frames,width,shot,layout,pass,locale,download,city,restore,transfers,
      before,files,out,hash,recovery,selections,data,near,expand,selectShare,
      ledger:ledgerProof,pauseNext:(operation=true)=>{hold=operation;held=null},
      paused:async()=>{await wait(()=>held,'paused reservation');assert.equal(held.status,200)},
      resume:async()=>{
        await send('Fetch.continueRequest',{requestId:held.requestId})
        await wait(()=>finished.has(held.networkId),'delayed reservation delivered')
        await frames()
      }})
  }else{
  await diagnose()
  await ledger('plan','tr')
  pass('annual-demand-and-first-gap')
  const count=requests.length
  async function invalid(){
    await press('#on-compare')
    await wait(()=>page(()=>document.getElementById('on-error')?.innerText.trim()),'invalid review',15000)
    await absent()
    assert.equal(requests.length,count)
  }
  await invalid()
  await copy(25)
  await invalid()
  await edit('#on-source',source)
  for(const bad of ['1,2.3','-1','71,8788265','999999601']){
    await edit('#on-capacity',bad)
    await invalid()
  }
  pass('invalid-and-missing-review')
  await edit('#on-capacity',local(below.capacity,'tr'))
  const partial=await needs('compare',below)
  assert.deepEqual([partial.focus,partial.preferred,partial.eligible],['25','excluded','false'])
  near(Number(partial.remaining),short-Number(below.capacity),1e-12)
  assert.deepEqual([partial.deltaMin,partial.deltaMax],['',''])
  const remainingText=new Intl.NumberFormat('tr',{maximumSignificantDigits:13}).format(Number(partial.remaining))
  assert.notEqual(remainingText,'0')
  assert.ok(await page(t=>document.querySelector('#on-comparison .on-lead').innerText.includes(t),remainingText))
  const partialStudy=readReport(await report('below.json'),below)
  pass('sub-microtonne-gap')
  await compare()
  const first=await report('needs.json')
  const result=readReport(first,review)
  assert.deepEqual(partialStudy.baseline,result.baseline)
  pass('rounded-capacity-restores-eligibility')

  async function checkSwitches(language='tr'){
    await ledger('after',language)
    const cost=await page(()=>document.querySelector('#on-comparison [data-scenario=proposed] .on-cost').innerText)
    const fmt=new Intl.NumberFormat(language,{maximumFractionDigits:2})
    for(const amount of [result.proposed.deltaMin,result.proposed.deltaMax])
      assert.ok(cost.includes(fmt.format(amount)+' €'),cost)
    const rows=await page(()=>[...document.querySelectorAll('#on-comparison [data-scenario=proposed] [data-axis][data-at]')]
      .map(row=>({...row.dataset,text:row.innerText})))
    assert.equal(rows.length,2)
    for(const axis of ['price','distance']){
      const row=rows.find(r=>r.axis===axis)
      assert.equal(row.criterion,'base')
      near(Number(row.at),result.proposed[axis].switches[0].at)
      assert.equal(row.atWinner,'0')
      const label=new Intl.NumberFormat(language,{maximumSignificantDigits:13}).format(Number(row.at))
      assert.ok(row.text.includes(label+(axis==='price'?' €/t':' km')),row.text)
    }
  }
  await checkSwitches()
  pass('reviewed-price-and-distance-switches')
  const headings=new Set()
  for(const language of ['en','de','tr']){
    await locale(language)
    await absent('#on-panel')
    await diagnose(language)
    await compare(language)
    await checkSwitches(language)
    headings.add(await page(()=>document.querySelector('#on-panel > summary').innerText.trim()))
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#on-capacity')
      await key('Tab',9)
      await frames()
      const info=await page(()=>{
        const panel=document.getElementById('on-panel'),root=document.documentElement
        const field=id=>document.getElementById('on-'+id)
        const inputs=['capacity','source','file'].map(field)
        const controls=inputs.concat(['compare','clear','export','use-25'].map(field))
        return {language:panel.closest('[lang]').lang,width:innerWidth,
          overflow:Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth),
          labelled:inputs.every(el=>!!el.labels?.[0]?.innerText.trim()),
          height:Math.min(...controls.map(el=>el.getBoundingClientRect().height)),
          keyboard:panel.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')}
      })
      assert.ok(info.language===language&&info.width===w&&info.overflow<=1&&info.labelled&&info.height>=44&&info.keyboard,
        JSON.stringify(info))
      layout.push(info)
      if(w==={en:1280,de:768,tr:320}[language]){
        await page(()=>document.activeElement.blur())
        await shot(language)
      }
    }
  }
  assert.equal(headings.size,3)
  pass('nine-keyboard-layouts')
  // The largest share receives all overflow. It still exceeds the capital budget.
  const capacity=await copy(100)
  await edit('#on-source',source)
  await needs('compare',{capacity,source})
  const blocked=await data('#on-after-100')
  assert.deepEqual([blocked.eligible,blocked.blocks],['false','budget'])
  near(Number(blocked.remaining),0)
  pass('budget-exclusion-preserved')

  async function reopen(file,label){
    const count=requests.length
    await press('#on-clear')
    assert.equal(await value('on-capacity'),'')
    assert.equal(await value('on-source'),'')
    await restore(file,label)
    await wait(async()=>await value('on-source')===source,'capacity inputs restored',15000)
    assert.equal(await value('on-capacity'),local(review.capacity,'tr'))
    assert.equal(requests.length,count)
    await absent()
  }
  await reopen(first,'original')
  const changed=structuredClone(result)
  changed.plans[1].minimum='0'
  changed.baseline.quotes.delivered.plans[1].base=-123
  changed.proposed.deltaMin=123456
  const bytes=Buffer.from(JSON.stringify(changed))
  const path=join(out,'changed-results.json')
  await writeFile(path,bytes,{flag:'wx'})
  files['changed-results.json']=hash(bytes)
  await reopen({path,bytes},'changed-results')
  await needs('compare',review)
  const replay=await report('replay.json')
  assert.ok(first.bytes.equals(replay.bytes))
  pass('inputs-only-recalculation')

  await selectShare(50)
  await absent('#on-panel')
  await diagnose('tr',50)
  const beforeRestore=requests.length
  await restore(first,'other-share')
  await wait(()=>page(()=>document.getElementById('on-error')?.innerText.trim()),'wrong share refused',15000)
  await absent()
  assert.equal(requests.length,beforeRestore)
  assert.equal(await value('on-capacity'),'')
  assert.equal(await value('on-source'),'')
  pass('different-focus-refused')

  // Pause a real successful response, change the review and then dispose the panel.
  for(const action of ['edit','dispose']){
    await copy(25)
    await edit('#on-source',source)
    hold=true
    held=null
    await press('#on-compare')
    await wait(()=>held,'delayed genuine capacity response')
    assert.equal(held.status,200)
    if(action==='edit')await edit('#on-capacity','1')
    else await selectShare(0)
    await send('Fetch.continueRequest',{requestId:held.requestId})
    await wait(()=>finished.has(held.networkId),'late delivery')
    await frames()
    await absent()
    if(action==='edit')assert.equal(await value('on-capacity'),'1')
    else await absent('#on-panel')
  }
  pass('late-reply-discarded')
  assert.ok(before.bytes.equals((await city('after.oecity')).bytes))
  assert.deepEqual(selections.map(r=>r.sha256),[hash(first.bytes),hash(bytes),hash(first.bytes)])
  assert.equal(await page(source=>[localStorage,sessionStorage].some(store=>Object.values(store)
    .some(x=>x.includes(source))),source),false)
  const receipts=await transfers.finish()
  assert.deepEqual(receipts.map(r=>r.file),['before.oecity','below.json','needs.json','replay.json','after.oecity'])
  assert.equal(new Set(receipts.map(r=>r.guid)).size,5)
  pass('unchanged-project-bytes')
  }
  const receipts=await transfers.finish()
  const version=await send('Browser.getVersion')
  assert.deepEqual(external,[])
  assert.deepEqual(exceptions,[])
  pass('no-external-requests-or-exceptions')
  await save('report.json',{schemaVersion:1,status:'PASS',scope:brief?'BRIEF_BROWSER':regret?'REGRET_BROWSER':timing?'TIMING_BROWSER':term?'TERM_BROWSER':reservation?'RESERVATION_BROWSER':'OUTLET_NEEDS_BROWSER',checks,layout,
    project,revision,basis,recovery,screenshots,files,...(brief?{ledger:ledgerProof}:{}),downloads:receipts,selections,browser:version.product,
    transport:browser.transport,externalRequests:external.length,uncaughtExceptions:exceptions.length,humanParticipants:0})
}catch(error){
  const screen=browser&&await browser.send('Page.captureScreenshot',{format:'png'}).catch(()=>null)
  if(screen?.data)await writeFile(join(out,'failure.png'),Buffer.from(screen.data,'base64'))
  await save('failure.json',{downloads:transfers.diagnostics(),status:'FAIL',checks,message:error.message,external,exceptions})
  throw error
}finally{
  if(browser)await browser.close()
  if(host&&host.exitCode===null){
    host.kill()
    await Promise.race([new Promise(r=>host.once('exit',r)),pause(2000)])
  }
  await writeFile(join(out,'host-stderr.log'),stderr)
}
