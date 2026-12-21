/** Check the two quote axes, their displayed thresholds and private replay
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
assert.ok(py&&arg&&modules&&isAbsolute(modules)&&!rest.length,
  'Usage: verify_quote_ranges.mjs PYTHON NEW_EVIDENCE_DIR ABSOLUTE_MODULE_DIR')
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
const pass=label=>{checks.push(label);console.log('RANGE PASS:',label)}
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
    if(['outlet-ranges','outlet-quotes','secondary-outlet'].includes(q?.op))requests.push(q)
    const intercept=hold&&q?.op==='outlet-ranges'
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
      height:Math.ceil(document.getElementById('qr-panel').getBoundingClientRect().height)+24}))
    await send('Emulation.setDeviceMetricsOverride',{width:w,height,deviceScaleFactor:1,mobile:false})
    await frames()
    await page(()=>{
      const r=document.getElementById('qr-panel').getBoundingClientRect()
      scrollTo({top:r.top+scrollY-12,behavior:'instant'})
    })
    await frames()
    assert.ok(await page(()=>{
      const r=document.getElementById('qr-panel').getBoundingClientRect()
      return r.top>=0&&r.bottom<=innerHeight
    }),'entire panel visible')
    const name='ranges-'+language+'.png'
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
  const report=name=>download('#qr-export','OpenEnviro_Quote_Ranges.json',name)
  async function restore({path,bytes},label){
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
      selections.push({label,...receipt})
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
  assert.equal(await page(()=>!!document.querySelector('#desk-investment,#so-panel,#qr-panel')),false)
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
  const freight={gate:'9',km:'30',rate:'0.1',source:'Örnek tarife B · 2031'}
  const ranges={priceMin:'12.5',priceMax:'120',kmMin:'10',kmMax:'1000',source:'Örnek aralık · 2031'}
  const value=id=>page(id=>document.getElementById(id).value,id)
  const absent=async(selector='#qr-result,#qr-export')=>assert.equal(await page(s=>!!document.querySelector(s),selector),false)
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
    assert.equal(result.focus,'25')
    return result
  }
  async function offer(outlet=cake,language='tr',reopening=false){
    await expand('#so-panel')
    if(!reopening)await fill('so',outlet,language)
    await run('so',{op:'secondary-outlet',outlet})
    await expand('#fq-panel')
    if(reopening){
      for(const [k,v] of Object.entries(freight))assert.equal((await value('fq-'+k)).replace(',','.'),v)
    }else await fill('fq',freight,language)
    await run('fq',{op:'outlet-quotes',outlet,freight})
    await expand('#qr-panel')
    await absent()
    for(const [k,v] of Object.entries(ranges))
      assert.equal((await value('qr-'+k)).replace(',','.'),reopening?v:'')
  }
  function near(actual,expected){
    assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<1e-7,actual+' != '+expected)
  }
  // The synthetic stream sends a constant annual wet mass through the
  // additional receiver. Discount the ten separate year-end transfers.
  const factor=Array.from({length:10},(_,i)=>1/1.05**(i+1)).reduce((a,b)=>a+b)
  const wet=71.87882618578124*factor
  const low={base:25,stress:0,regret:0},high={base:0,stress:0,regret:0}
  async function calculate(outlet=cake,tariff=freight,inputs=ranges,preferred='mixed'){
    await absent()
    const r=await run('qr',{op:'outlet-ranges',outlet,freight:tariff,ranges:inputs})
    assert.equal(r.preferred,preferred)
    assert.equal(r.tie,'true')
    if(preferred==='excluded')assert.deepEqual([r.deltaMin,r.deltaMax],[undefined,undefined])
    else{
      near(Number(r.deltaMin),preferred==='mixed'?-110*wet:0)
      near(Number(r.deltaMax),preferred==='mixed'?96.5*wet:0)
    }
  }
  function readReport(file,outlet){
    const r=JSON.parse(file.bytes)
    assert.equal(r.schema,'oe-outlet-ranges/1')
    assert.deepEqual(r.ranges,ranges)
    assert.equal(r.projectWritten,false)
    assert.equal(r.externalAcceptance,'NOT_ASSERTED')
    assert.deepEqual([r.splitMin,r.splitMax,r.equalityMinKm,r.equalityMaxKm,r.touchesTie],[10,109,35,1000,true])
    const {quotes:q}=r
    assert.equal(q.schema,'oe-outlet-quotes/1')
    assert.deepEqual(q.freight,freight)
    const d=q.delivered
    assert.equal(d.schema,'oe-secondary-outlet/1')
    assert.deepEqual([d.id,d.revision,d.basis,d.recovery,d.focus,d.settings,d.outlet],
      [project,revision,basis,recovery,25,settings,outlet])
    assert.deepEqual([d.firstYear,d.endYear,d.years.length],[2031,2040,10])
    assert.deepEqual(d.plans.map(p=>p.share),[0,25,50,75,100])
    const excluded=outlet.capacity==='50'
    assert.equal(r.preferred,excluded?'excluded':'mixed')
    assert.equal(d.plans[1].feasible,!excluded)
    if(excluded){
      const excess=d.plans[1].violations.find(v=>v.code==='cake')
      assert.equal(excess.year,2031)
      near(excess.excess,21.87882618578124)
      assert.deepEqual([r.deltaMin,r.deltaMax,d.plans[1].base],[null,null,null])
    }else{
      near(r.discountedWetT,wet)
      near(r.deltaMin,-110*wet)
      near(r.deltaMax,96.5*wet)
    }
    for(const axis of ['price','distance']){
      assert.deepEqual(r[axis].low,excluded?high:low)
      assert.deepEqual(r[axis].high,high)
      assert.equal(r[axis].switches.length,excluded?0:1)
    }
    return r
  }
  await offer()
  const count=requests.length
  async function invalid(){
    await press('#qr-run')
    await wait(()=>page(()=>document.getElementById('qr-error')?.innerText.trim()),'range error',15000)
    await absent()
    assert.equal(requests.length,count)
  }
  const {source,...numbers}=ranges
  await fill('qr',numbers)
  await invalid()
  await edit('#qr-source',source)
  for(const [field,bad] of [['priceMin','1,2.3'],['priceMax','11'],['kmMax','9'],['kmMax','100001']]){
    await edit('#qr-'+field,bad)
    await invalid()
    await edit('#qr-'+field,ranges[field].replace('.',','))
  }
  pass('missing-invalid-reversed')

  await calculate()
  const first=await report('ranges.json')
  const result=readReport(first,cake)
  pass('range-cost-bounds')

  // Base prices are affine in the discounted transfer. The 0% alternative
  // pays nothing at this receiver. Distance tie and plan switch are distinct.
  const [idle,active]=result.quotes.delivered.plans
  const switchPrice=15+(idle.base-active.base)/wet
  near(switchPrice,104.17723904724036)
  for(const axis of ['price','distance']){
    const row=result[axis].switches[0]
    assert.deepEqual([row.criterion,row.before,row.atWinner,row.after],['base',25,0,0])
    near(row.at,axis==='price'?switchPrice:(switchPrice-9)/0.1)
    assert.match(row.exact,/^\d+\/[1-9]\d*$/)
  }
  pass('plan-switches')

  const headings=new Set()
  for(const language of ['en','de','tr']){
    await locale(language)
    await absent()
    await offer(cake,language)
    await fill('qr',ranges,language)
    await calculate()
    headings.add(await page(()=>document.querySelector('#qr-panel > summary').innerText.trim()))
    // Verify the clipped equality segment separately from the two plan switches.
    const segment=await page(()=>{
      const line=document.querySelector('#qr-plot line')
      return line&&['x1','y1','x2','y2'].map(k=>Number(line.getAttribute(k)))
    })
    assert.ok(segment)
    const expected=[100*(35-10)/(1000-10),100,100,100*(120-109)/(120-12.5)]
    segment.forEach((value,i)=>near(value,expected[i]))
    const displayed=await page(()=>[...document.querySelectorAll('#qr-switches [data-axis][data-criterion]')]
      .map(row=>({...row.dataset,text:row.innerText})))
    assert.equal(displayed.length,2)
    for(const axis of ['price','distance']){
      const row=displayed.find(r=>r.axis===axis)
      assert.deepEqual([row.criterion,row.before,row.atWinner,row.after],['base','25','0','0'])
      near(Number(row.at),result[axis].switches[0].at)
      const label=new Intl.NumberFormat(language,{maximumSignificantDigits:13}).format(Number(row.at))
      assert.ok(row.text.includes(label+(axis==='price'?' €/t':' km')),row.text)
    }
    const visible=await page(()=>document.getElementById('qr-result').innerText)
    assert.ok(visible.includes(source))
    for(const v of [result.deltaMin,result.deltaMax])
      assert.ok(visible.includes(new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(v)+' €'))
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#qr-priceMin')
      await key('Tab',9)
      await frames()
      const info=await page(keys=>{
        const panel=document.getElementById('qr-panel'),root=document.documentElement
        const inputs=keys.map(k=>document.getElementById('qr-'+k))
        const controls=inputs.concat(['run','clear','export'].map(k=>document.getElementById('qr-'+k)))
        if(!document.getElementById('qr-plot')?.getClientRects().length)throw Error('Missing chart')
        return {language:panel.closest('[lang]').lang,width:innerWidth,
          overflow:Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth),
          labelled:inputs.every(el=>!!el.labels?.[0]?.innerText.trim()),
          height:Math.min(...controls.map(el=>el.getBoundingClientRect().height)),
          keyboard:panel.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')}
      },Object.keys(ranges))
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

  const flat={...freight,gate:'15',rate:'0'}
  await edit('#fq-gate','15')
  await absent()
  await edit('#fq-rate','0')
  await run('fq',{op:'outlet-quotes',outlet:cake,freight:flat})
  await expand('#qr-panel')
  const equal={...ranges,priceMin:'15',priceMax:'15'}
  await fill('qr',equal)
  await calculate(cake,flat,equal,'tie')
  pass('zero-rate-tie')
  const capped={...cake,capacity:'50'}
  await edit('#so-capacity','50')
  await absent()
  await offer(capped)
  await fill('qr',ranges)
  await calculate(capped,freight,ranges,'excluded')
  readReport(await report('excluded.json'),capped)
  pass('capacity-exclusion')

  async function reopen(file,label){
    const count=requests.length
    await press('#so-clear')
    assert.equal(await value('so-source'),'')
    await restore(file,label)
    await wait(async()=>await value('so-source')===cake.source,'restored assumptions',15000)
    assert.equal(requests.length,count)
    await absent('#so-result,#fq-result,#qr-result,#qr-export')
    await offer(cake,'tr',true)
    assert.equal(requests.length,count+2)
  }
  await reopen(first,'original')
  const changed=structuredClone(result)
  changed.deltaMin=123456
  changed.price.low.base=100
  changed.quotes.delivered.plans[1].base=-123
  const bytes=Buffer.from(JSON.stringify(changed))
  const path=join(out,'changed-results.json')
  await writeFile(path,bytes,{flag:'wx'})
  files['changed-results.json']=hash(bytes)
  await reopen({path,bytes},'changed-results')
  await calculate()
  const replay=await report('replay.json')
  assert.ok(first.bytes.equals(replay.bytes))
  pass('inputs-only-recalculation')
  await selectShare(50)
  await restore(first,'other-share')
  await wait(()=>page(()=>document.getElementById('so-error')?.innerText.trim()),'wrong share refused',15000)
  await absent('#so-result,#fq-result,#qr-result,#qr-export')
  pass('different-focus-refused')

  await selectShare(25)
  await offer()
  await fill('qr',ranges)
  hold=true
  await press('#qr-run')
  await wait(()=>held,'delayed genuine range response')
  assert.equal(held.status,200)
  await selectShare(0)
  await send('Fetch.continueRequest',{requestId:held.requestId})
  await wait(()=>finished.has(held.networkId),'late delivery')
  await frames()
  await absent('#so-result,#fq-result,#qr-result,#qr-export')
  pass('late-reply-discarded')
  assert.ok(before.bytes.equals((await city('after.oecity')).bytes))
  assert.deepEqual(selections.map(r=>r.sha256),[hash(first.bytes),hash(bytes),hash(first.bytes)])
  assert.equal(await page(source=>[localStorage,sessionStorage].some(store=>Object.values(store)
    .some(x=>x.includes(source))),ranges.source),false)
  const receipts=await transfers.finish()
  assert.deepEqual(receipts.map(r=>r.file),['before.oecity','ranges.json','excluded.json','replay.json','after.oecity'])
  assert.equal(new Set(receipts.map(r=>r.guid)).size,5)
  pass('unchanged-project-bytes')
  const version=await send('Browser.getVersion')
  assert.deepEqual(external,[])
  assert.deepEqual(exceptions,[])
  pass('no-external-requests-or-exceptions')
  await save('report.json',{schemaVersion:1,status:'PASS',scope:'QUOTE_RANGES_BROWSER',checks,layout,
    project,revision,basis,recovery,screenshots,files,downloads:receipts,selections,browser:version.product,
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
