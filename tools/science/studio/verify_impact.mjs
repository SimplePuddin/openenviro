/** Local React buyer withdrawal acceptance. All values come from Chromium and the saved file. */
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,readdir,writeFile} from 'node:fs/promises'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {studioDownloads} from './studio_downloads.mjs'
import {launchStudioBrowser} from './studio_startup.mjs'

const [py,arg,modules,...rest]=process.argv.slice(2)
assert.ok(py&&arg&&modules&&isAbsolute(modules)&&!rest.length,'Usage: verify_impact.mjs PYTHON NEW_EVIDENCE_DIR ABSOLUTE_MODULE_DIR')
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
const checks=[],layout=[],external=[],exceptions=[],screenshots={},years=[]
const pass=label=>{checks.push(label);console.log('BUYER IMPACT PASS:',label)}
const save=(name,doc)=>writeFile(join(out,name),JSON.stringify(doc,null,2)+'\n')
let browser,host,stdout='',stderr='',hostError
function checkSession(){
  if(hostError||host.exitCode!==null)throw Error('Scientific host stopped. '+(hostError||stderr))
  if(exceptions.length||external.length)throw Error('Browser exception or external request')
}
async function wait(probe,label,timeout=30000){
  const stop=Date.now()+timeout
  while(Date.now()<stop){
    checkSession()
    const value=await probe()
    if(value)return value
    await pause(70)
  }
  throw Error('Timeout waiting for '+label)
}

// Independent hand calculation of this synthetic fixture. Opening carry is 100 t from year two.
// Haul at 20 km x 0.10 EUR/t/km and disposal at 20 EUR/t apply only to the returned tonnage.
function checkYear(observed,year){
  const i=year-2031,carry=i?100:0
  const expected={opening:[carry,carry],product:[2362.5,2362.5],sold:[2200,0],closing:[100,100],
    overflow:[62.5+carry,2262.5+carry],screen:[262.5,262.5],returned:[325+carry,2525+carry],
    open:[0,0],common:[23565+carry,25765+carry],revenue:[44000,0]}
  expected.occupied=expected.common.map(t=>t*1.375)
  expected.remaining=expected.common.map(t=>500000-((i+1)*t-carry)*1.375)
  expected.haul=expected.returned.map(t=>2*t)
  expected.disposal=expected.returned.map(t=>20*t)
  expected.net=expected.returned.map((t,j)=>expected.remaining[j]<0?null:1027175+t*22-expected.revenue[j])
  assert.equal(observed.year,year)
  assert.deepEqual(observed.feed,[36500,18250,4500,2362.5])
  for(const [key,values] of Object.entries(expected))assert.deepEqual(observed.values[key],values,key+' in '+year)
  const [before,after]=expected.net
  assert.deepEqual(observed.costs,{before,after,delta:after===null?null:92400,lost:44000,haul:4400,disposal:44000})
  assert.equal(observed.withheld,year>=2045)
  assert.equal(observed.highlight,year)
}

function checkHistory(raw,id){
  const pieces=raw.toString('utf8').split('\n')
  assert.equal(pieces.length,3)
  assert.equal(pieces[0],'OE-CITY/5')
  assert.equal(pieces[1],hash(pieces[2]))
  const {current,past,future}=JSON.parse(pieces[2])
  assert.deepEqual(future,[])
  assert.deepEqual(past.map(p=>p.doc.revision),[3])
  assert.equal(current.doc.id,id)
  assert.equal(current.doc.revision,4)
  assert.equal(current.plant.buyer,null)
  for(const prior of past){
    assert.equal(prior.plant.buyer.name,'Grower 03')
    assert.equal(prior.plant.buyer.capacity,'2200')
    assert.deepEqual({...prior,doc:{...prior.doc,revision:4},plant:{...prior.plant,buyer:null}},current)
  }
}

try{
  host=spawn(py,['-B','tools/science/studio/workspace.py','--no-browser','--modules',modules],
    {stdio:['ignore','pipe','pipe'],windowsHide:true})
  host.on('error',e=>hostError=e)
  host.stdout.on('data',x=>stdout=(stdout+x).slice(-4000))
  host.stderr.on('data',x=>stderr=(stderr+x).slice(-4000))
  const url=await wait(()=>stdout.match(/http:\/\/127\.0\.0\.1:\d+\/#[-_A-Za-z0-9]{43}/)?.[0],'loopback host')
  const origin=new URL(url).origin
  browser=await launchStudioBrowser(executable,out,event=>{
    transfers.observe(event)
    const {method,params}=event
    if(method==='Runtime.exceptionThrown')exceptions.push(params.exceptionDetails.exception?.description??params.exceptionDetails.text)
    const target=method==='Network.requestWillBeSent'?params.request.url:method==='Network.webSocketCreated'?params.url:''
    if(/^(https?|wss?):/i.test(target)&&new URL(target).origin!==origin)external.push(new URL(target).origin)
  })
  const send=browser.send
  async function page(fn,param=null){
    const result=await send('Runtime.evaluate',{expression:'('+fn.toString()+')('+JSON.stringify(param)+')',returnByValue:true,awaitPromise:true})
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text)
    return result.result?.value
  }
  const enabled=id=>page(key=>{
    const b=document.getElementById(key)
    return !!(b&&!b.disabled&&!b.closest('[inert],[aria-busy="true"]')&&b.getClientRects().length)
  },id)
  async function click(id){
    await wait(()=>enabled(id),id)
    await page(key=>document.getElementById(key).click(),id)
  }
  async function choose(id,value){
    await wait(()=>enabled(id),id)
    await page(([key,v])=>{
      const control=document.getElementById(key)
      control.value=String(v)
      if(control.value!==String(v))throw Error('Missing choice in '+key)
      control.dispatchEvent(new Event('change',{bubbles:true}))
    },[id,value])
  }
  async function enter(){
    await wait(()=>enabled('city-impact'),'React workspace button')
    assert.ok(await page(()=>{
      const button=document.getElementById('city-impact')
      button.focus()
      return document.activeElement===button
    }))
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32})
    await wait(()=>enabled('impact-year'),'buyer result')
  }
  async function identity(revision,hasBuyer){
    return wait(()=>page(([rev,active])=>{
      const root=document.getElementById('oe-compare')
      if(!root||!root.querySelector('#buyer-impact'))return false
      const {revision,hasBuyer,project}=root.dataset
      return revision===String(rev)&&hasBuyer===String(active)&&project
    },[revision,hasBuyer]),'project revision '+revision)
  }
  async function readYear(year){
    await wait(()=>page(y=>document.querySelector('#impact-years tr[aria-current=true] th')?.textContent===String(y),year),'active year '+year)
    const row=await page(()=>{
      const get=id=>document.getElementById('impact-'+id)
      const number=x=>x.dataset.value===''?null:Number(x.dataset.value)
      const values=Object.fromEntries([...document.querySelectorAll('#buyer-impact tr[data-field]')]
        .map(tr=>[tr.dataset.field,[...tr.querySelectorAll('td')].map(number)]))
      const costs=Object.fromEntries(['before','after','delta','lost','haul','disposal'].map(k=>[k,number(get(k))]))
      return {year:Number(get('year').value),highlight:Number(get('years').querySelector('tr[aria-current=true] th').textContent),
        feed:[...document.querySelectorAll('#buyer-impact .oe-feed strong')].map(number),values,costs,
        withheld:get('delta').textContent.trim()==='—'}
    })
    checkYear(row,year)
    return row
  }
  async function shot(name){
    await page(async()=>{
      document.getElementById('oe-compare').scrollIntoView({block:'start',behavior:'instant'})
      await document.fonts.ready
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    })
    const bytes=Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64')
    assert.equal(bytes.readUInt32BE(0),0x89504e47)
    await writeFile(join(out,name),bytes)
    screenshots[name]=hash(bytes)
  }
  async function width(w){
    await send('Emulation.setDeviceMetricsOverride',{width:w,height:940,deviceScaleFactor:1,mobile:false})
    await wait(()=>page(v=>innerWidth===v,w),'viewport '+w)
  }

  for(const domain of ['Page','DOM','Network','Runtime'])await send(domain+'.enable')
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
  await click('deskOpen')
  await click('city-compost-example')
  await wait(()=>enabled('city-approve'),'synthetic preview')
  assert.equal(await page(()=>document.querySelector('#city-impact')!==null),false)
  await click('city-approve')
  await enter()
  const project=await identity(1,true)
  assert.match(project,/^city-[0-9a-f]{20}$/)
  assert.match(await page(()=>document.querySelector('#buyer-impact .oe-basis').innerText),/Synthetic example.*EUR 2031/)
  pass('Only the approved synthetic project opens a keyboard-accessible buyer comparison')

  assert.deepEqual(await page(()=>[...document.querySelectorAll('#impact-year option')].map(o=>Number(o.value))),
    Array.from({length:20},(_,i)=>2031+i))
  assert.equal(await page(()=>document.querySelectorAll('#impact-years tbody tr').length),20)
  for(let year=2031;year<=2050;year++){
    if(year!==2031)await choose('impact-year',year)
    years.push(await readYear(year))
  }
  pass('Every year reconciles sold product, inventory, overflow, disposal, revenue and net cost')
  await choose('impact-year',2045)
  assert.equal((await readYear(2045)).costs.before,992525)
  pass('Withdrawal advances exhaustion to 2045 and unpriced annual differences stay blank')

  await choose('impact-year',2031)
  for(const language of ['en','tr','de']){
    await choose('lang',language)
    await wait(()=>page(k=>document.getElementById('buyer-impact')?.lang===k,language),'language '+language)
    assert.equal(await identity(1,true),project)
    await readYear(2031)
    for(const w of [320,768,1280]){
      await width(w)
      const item=await page(()=>{
        const d=document.documentElement,c=document.getElementById('oe-compare'),year=c.querySelector('#impact-year')
        const controls=[...c.querySelectorAll('button,input,select')].filter(el=>el.getClientRects().length)
        return {language:d.lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
          controls:controls.length,minHeight:Math.min(...controls.map(el=>el.getBoundingClientRect().height)),
          labels:year.labels.length,delta:c.querySelector('#impact-delta').innerText}
      })
      assert.equal(item.language,language)
      assert.ok(item.clientWidth>0&&item.scrollWidth<=item.clientWidth&&item.controls>=3&&item.minHeight>=44&&item.labels>0,JSON.stringify(item))
      assert.equal(item.delta,language==='en'?'+92,400 €':'+92.400 €')
      layout.push(item)
      if(w===({en:1280,tr:320,de:768})[language])await shot('impact-'+language+'.png')
    }
  }
  pass('Nine layouts retain localized costs, labeled controls and the same project')
  await choose('lang','en')
  await width(1280)
  await click('impact-withdraw')
  await wait(()=>enabled('impact-confirm'),'pending withdrawal')
  assert.equal(await identity(1,true),project)
  await click('impact-cancel')
  await wait(()=>enabled('impact-withdraw'),'cancel')
  assert.equal(await identity(1,true),project)
  assert.deepEqual(await readYear(2031),years[0])
  pass('Cancellation preserves the original buyer and revision')
  await click('impact-withdraw')
  await click('impact-confirm')
  assert.equal(await identity(2,false),project)
  assert.deepEqual(await readYear(2031),years[0])
  await shot('impact-withdrawn.png')
  pass('Explicit approval removes the buyer and retains the original comparison')
  await click('impact-undo')
  assert.equal(await identity(3,true),project)
  await click('impact-redo')
  assert.equal(await identity(4,false),project)
  assert.deepEqual(await readYear(2031),years[0])
  pass('Undo and redo preserve identity and recalculate the two states')
  const path=join(downloads,'OpenEnviro_Impact.oecity')
  const raw=await transfers.capture(()=>click('impact-save'),'OpenEnviro_Impact.oecity',
    'OpenEnviro_Impact.oecity',{timeout:30000,check:checkSession})
  checkHistory(raw,project)
  const recoverySha256=hash(raw)
  pass('The browser download contains the approved OE-CITY/5 inputs and exact history')
  await click('impact-close')
  await click('city-home')
  await wait(()=>enabled('city-copy-file'),'file picker')
  const {root}=await send('DOM.getDocument')
  const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#city-copy-file'})
  assert.ok(nodeId)
  await send('DOM.setFileInputFiles',{nodeId,files:[path]})
  await click('city-restore')
  await click('city-approve')
  await enter()
  const reopened=await identity(4,false)
  assert.match(reopened,/^city-[0-9a-f]{20}$/)
  assert.notEqual(reopened,project)
  assert.deepEqual(await readYear(2031),years[0])
  await choose('impact-year',2045)
  assert.deepEqual(await readYear(2045),years[14])
  pass('A restored copy gets its own project identity and repeats priced and unpriced comparisons')
  const version=await send('Browser.getVersion')
  assert.deepEqual(exceptions,[])
  assert.deepEqual(external,[])
  pass('No external requests or runtime exceptions')
  await save('report.json',{downloads:await transfers.finish(),schemaVersion:1,status:'PASS',scope:'REACT_BUYER_IMPACT_BROWSER',checks,layout,
    years,project,reopened,revision:4,recoverySha256,screenshots,browser:version.product,
    externalRequests:external.length,uncaughtExceptions:exceptions.length})
}catch(e){
  await save('failure.json',{downloads:transfers.diagnostics(),status:'FAIL',checks,message:e.message,external,exceptions})
  throw e
}finally{
  if(browser)await browser.close()
  if(host&&host.exitCode===null){
    host.kill()
    await Promise.race([new Promise(r=>host.once('exit',r)),pause(2000)])
  }
  await writeFile(join(out,'host-stderr.log'),stderr)
}
