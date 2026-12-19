/** Local React comparison of exclusive digestion and compost flows. Browser and downloaded evidence only. */
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,readFile,readdir,rename,unlink,writeFile} from 'node:fs/promises'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {launchStudioBrowser} from './studio_startup.mjs'

const [py,arg,modules,...rest]=process.argv.slice(2)
assert.ok(py&&arg&&modules&&isAbsolute(modules)&&!rest.length,'Usage: verify_split.mjs PYTHON NEW_EVIDENCE_DIR ABSOLUTE_MODULE_DIR')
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
const checks=[],layout=[],external=[],exceptions=[],screenshots={},files={}
const pass=label=>{checks.push(label);console.log('FEED SPLIT PASS:',label)}
const save=(name,doc)=>writeFile(join(out,name),JSON.stringify(doc,null,2)+'\n')
let browser,host,stdout='',stderr='',hostError
async function wait(probe,label,timeout=30000){
  const stop=Date.now()+timeout
  while(Date.now()<stop){
    if(hostError||host.exitCode!==null)throw Error('Scientific host stopped. '+(hostError||stderr))
    if(exceptions.length||external.length)throw Error('Browser exception or external request')
    const value=await probe()
    if(value)return value
    await pause(70)
  }
  throw Error('Timeout waiting for '+label)
}

// The synthetic 2031 city has one 4,500 t/year receiver operating 300 days.
// For 2,250 wet t sent to the digester, 50% dry × 80% VS × 50% eligible × 60% conversion
// gives 270 t reacted. Reference values below use the independent elemental balance
// of the 49/7/40/3.5/0.5% CHONS substrate at 22.414 dry normal m³ per kmol.
const preset={share:50,capacity:10,conversion:60,capture:90,chp:80,water:0.1,aux:25,cakeLimit:2000,liquidLimit:3000,reactor:500}
function near(observed,expected,field){
  assert.ok(Number.isFinite(observed)&&Number.isFinite(expected)&&
    Math.abs(observed-expected)<=1e-8+1e-12*Math.abs(expected),field+' '+observed+' vs '+expected)
}
function audit(report,id,settings){
  assert.equal(report.schema,'oe-feed-split/1')
  assert.equal(report.id,id)
  assert.equal(report.revision,1)
  assert.equal(report.scenario,'SYNTHETIC_SCREENING')
  assert.equal(report.projectWritten,false)
  assert.match(report.basis,/^[0-9a-f]{64}$/)
  assert.match(report.recovery,/^[0-9a-f]{64}$/)
  assert.deepEqual(Object.keys(report.settings).sort(),Object.keys(settings).sort())
  for(const [key,amount] of Object.entries(settings)){
    assert.equal(typeof report.settings[key],'string')
    assert.notEqual(report.settings[key],'')
    assert.equal(Number(report.settings[key]),amount)
  }
  assert.equal(report.years.length,20)
  const requested=4500*settings.share/100,wet=Math.min(requested,300*settings.capacity),rest=4500-wet
  const product=rest*0.525,scale=wet/2250
  let carry=0,space=500000
  for(const [i,row] of report.years.entries()){
    const year=2031+i,ad=row.ad
    const sold=Math.min(2200,carry+product),closing=Math.min(100,carry+product-sold)
    // Half the wet compost feed is dry. 30% of that is lost. The remainder
    // yields a 60%-solids product, of which the screen rejects one tenth.
    const overflow=carry+product-sold-closing,returned=rest*0.5*0.7/0.6*0.1+overflow
    const common=23240+returned
    space-=1.375*common
    for(const [k,v] of Object.entries({year,generated:36500,sorted:18250,accepted:4500,requested,diverted:wet,
      spill:requested-wet,compost:rest,product,opening:carry,sold,closing,overflow,returned,common,remaining:space,
      cityError:0,unresolved:0,netElectric:ad.netElectric-row.blower})){
      near(row[k],v,year+' '+k)
    }
    carry=closing
    near(row.baseline.product,2362.5,'baseline product')
    near(row.baseline.common,23565+(i?100:0),'baseline disposal')
    near(row.baseline.remaining,500000-((i+1)*23665-100)*1.375,'baseline space')
    for(const [k,v] of Object.entries({year,wet,eligible:wet*0.2,converted:270*scale,addedWater:wet*0.1,
      reactionWater:62.70041954256008*scale,digestate:2153.788261857812*scale,methane:132258.03456812658*scale,
      netElectric:269394.5688429371*scale,volume:1000*scale,massError:0,waterError:0,methaneError:0})){
      near(ad[k],v,year+' AD '+k)
    }
    near(ad.cake+ad.liquid,ad.digestate,'digestate destinations')
    near(ad.wet+ad.addedWater,ad.digestate+ad.gasMass+ad.sideMass,'AD wet tonnes')
    near(ad.captured+ad.fugitive,ad.methane,'methane capture')
    near(ad.chp+ad.flare,ad.captured,'methane use')
    near(ad.emitted+0.98*ad.chp+0.99*ad.flare,ad.methane,'methane fate')
    near(row.cakeSent,Math.min(settings.cakeLimit,ad.cake),'cake outlet')
    near(row.liquidSent,Math.min(settings.liquidLimit,ad.liquid),'liquid outlet')
    near(row.cakeOpen+row.cakeSent,ad.cake,'cake shortfall')
    near(row.liquidOpen+row.liquidSent,ad.liquid,'liquid shortfall')
    near(row.reactorMargin,settings.reactor-ad.volume,'reactor margin')
    for(const [flag,expected] of Object.entries({cake:row.cakeOpen>0,liquid:row.liquidOpen>0,
      adCapacity:wet<requested,reactor:row.reactorMargin<0})){
      assert.equal(row.flags.includes(flag),expected,year+' '+flag)
    }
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
  browser=await launchStudioBrowser(executable,out,({method,params})=>{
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
  async function shot(name){
    await page(async()=>{
      document.getElementById('split-results').scrollIntoView({block:'start',behavior:'instant'})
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
  await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})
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
  assert.equal(await page(()=>!!document.getElementById('desk-split')),false)
  await click('city-approve')

  async function keypress(key,code,virtual){
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',
      {type,key,code,windowsVirtualKeyCode:virtual,nativeVirtualKeyCode:virtual})
  }
  async function focus(id){
    await wait(()=>enabled(id),id)
    assert.ok(await page(k=>{
      const el=document.getElementById(k)
      el.focus()
      return document.activeElement===el
    },id))
  }
  async function open(){
    await focus('desk-split')
    await keypress(' ','Space',32)
    await wait(()=>enabled('split-preset'),'split editor')
    const initial=await page(()=>{
      const {project,revision}=document.getElementById('cityDesk').dataset
      return {project,revision,mode:document.getElementById('split-source').dataset.mode,
        blank:[...document.querySelectorAll('#feed-split input[type=text]')].filter(e=>e.value==='').length}
    })
    assert.equal(initial.revision,'1')
    assert.match(initial.project,/^city-[0-9a-f]{20}$/)
    assert.equal(initial.mode,'empty')
    assert.equal(initial.blank,10)
    await absent()
    return initial.project
  }
  async function absent(){
    await wait(()=>page(()=>!document.querySelector('#split-results, #split-download')),'no stale result or download')
  }
  async function input(name,v){
    const id='split-'+name
    await focus(id)
    await page(k=>document.getElementById(k).select(),id)
    await send('Input.insertText',{text:String(v)})
    await wait(()=>page(([k,x])=>document.getElementById(k)?.value===String(x),[id,v]),'edit '+name)
    await absent()
  }
  async function upload(id,path){
    await wait(()=>enabled(id),id)
    const {root}=await send('DOM.getDocument')
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#'+id})
    assert.ok(nodeId)
    await send('DOM.setFileInputFiles',{nodeId,files:[path]})
  }
  async function download(id,original,name){
    const src=join(downloads,original),dest=join(downloads,name)
    assert.ok(!existsSync(src)&&!existsSync(dest))
    await click(id)
    // Chromium presents the final name only after the download has completed.
    // A Windows scanner can briefly retain a handle after the rename.
    await wait(async()=>{
      try{await rename(src,dest);return true}
      catch(error){if(['ENOENT','EBUSY','EPERM','EACCES'].includes(error.code))return false;throw error}
    },'browser download '+original)
    const bytes=await readFile(dest)
    assert.ok(bytes.length>0&&bytes.length<=4*1024*1024)
    files['downloads/'+name]=hash(bytes)
    return bytes
  }
  async function displayed(report){
    const visible=await page(()=>{
      const value=id=>{
        const el=document.getElementById('split-'+id)
        if(!el||!el.dataset.value||!el.textContent.trim()||!el.getClientRects().length)throw Error('Missing output '+id)
        return Number(el.dataset.value)
      }
      const table=document.querySelectorAll('#split-years tbody tr')
      return {year:Number(document.getElementById('split-year').value),
        active:Number(document.querySelector('#split-years tr[aria-current=true] th')?.textContent),
        period:[...table].map(tr=>Number(tr.querySelector('th').textContent)),
        comparison:[...document.querySelectorAll('#split-comparison tr[data-field]')].map(tr=>[
          tr.dataset.field,...[...tr.querySelectorAll('td')].map(td=>Number(td.dataset.value))]),
        values:['feed','ad','compost','methane','digestate','netElectric'].map(value)}
    })
    const row=report.years.find(r=>r.year===visible.year)
    assert.ok(row)
    assert.equal(visible.active,row.year)
    assert.deepEqual(visible.period,report.years.map(r=>r.year))
    assert.equal(visible.comparison.length,6)
    for(const [field,base,split] of visible.comparison){
      near(base,row.baseline[field],'baseline '+field)
      near(split,row[field],'alternative '+field)
    }
    const expected=[row.accepted,row.diverted,row.compost,row.ad.methane,row.ad.digestate,row.netElectric]
    expected.forEach((n,i)=>near(visible.values[i],n,'displayed '+i))
  }
  async function calculate(name,id,settings){
    await absent()
    await click('split-calculate')
    await wait(async()=>{
      const failure=await page(()=>document.getElementById('split-error')?.innerText)
      if(failure)throw Error(failure)
      return enabled('split-download')
    },'fresh '+name+' report')
    const bytes=await download('split-download','OpenEnviro_Feed_Split.json',name+'.json')
    const result=JSON.parse(bytes.toString('utf8'))
    audit(result,id,settings)
    await displayed(result)
    return result
  }

  const project=await open()
  pass('approved-project-keyboard-empty')
  await click('split-preset')
  await wait(()=>page(()=>document.getElementById('split-source')?.dataset.mode==='preset'),'explicit assumptions')
  const base=await calculate('preset',project,preset)
  assert.equal(base.firstShortfall,null)
  near(base.years[0].blower,1208.8763512823111,'compost demand')
  near(base.years[0].netElectric,268185.6924916548,'combined net')
  assert.equal(base.firstLimit,2031)
  await focus('split-year')
  for(const [key,virtual,expected] of [['End',35,2050],['Home',36,2031]]){
    await keypress(key,key,virtual)
    await wait(()=>page(v=>Number(document.getElementById('split-year')?.value)===v,expected),'slider year '+expected)
    await displayed(base)
  }
  pass('preset-twenty-year-ledger')

  const titles={en:'Compost or digestion?',tr:'Kompost mu, çürütme mi?',de:'Kompost oder Vergärung?'}
  for(const [language,title] of Object.entries(titles)){
    await choose('lang',language)
    await wait(()=>page(t=>document.getElementById('split-title')?.innerText===t,title),'language '+language)
    await displayed(base)
    for(const w of [320,768,1280]){
      await width(w)
      const info=await page(async()=>{
        await document.fonts.ready
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        const d=document.documentElement,root=document.getElementById('feed-split')
        const controls=[...root.querySelectorAll('button,input,select')].filter(el=>el.getClientRects().length)
        const inputs=controls.filter(el=>el.tagName!=='BUTTON')
        const labels=inputs.filter(el=>el.labels?.length).length
        return {language:root.lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
          controls:controls.length,minHeight:Math.min(...controls.map(el=>el.getBoundingClientRect().height)),
          inputs:inputs.length,labels}
      })
      assert.equal(info.language,language)
      assert.ok(info.clientWidth>0&&info.scrollWidth<=info.clientWidth&&info.controls>=15&&
        info.minHeight>=44&&info.labels===info.inputs&&info.labels>=12,JSON.stringify(info))
      layout.push(info)
      if(w===({en:1280,tr:320,de:768})[language])await shot('split-'+language+'.png')
    }
  }
  await send('Emulation.setEmulatedMedia',{media:'print'})
  assert.ok(await page(()=>!!document.getElementById('split-results')?.getClientRects().length&&
    !document.getElementById('split-download')?.getClientRects().length),'print results remain visible without interactive controls')
  await send('Emulation.setEmulatedMedia',{media:'screen'})
  pass('localized-layouts-and-print')

  await input('share',101)
  await click('split-calculate')
  await wait(()=>page(()=>document.getElementById('split-share')?.getAttribute('aria-invalid')==='true'&&
    document.activeElement?.id==='split-share'&&document.getElementById('split-error')?.innerText),'invalid share')
  await absent()
  pass('invalid-edit-clears-results')

  await input('share',0)
  await input('water','0,1')
  const zero=await calculate('zero',project,{...preset,share:0})
  for(const row of zero.years){
    for(const field of ['product','sold','common','remaining','unresolved','blower'])near(row[field],row.baseline[field],field)
    assert.equal(row.ad.methane,0)
    assert.equal(row.ad.digestate,0)
  }
  pass('zero-share-original-compost')
  await choose('lang','en')
  await wait(()=>page(()=>document.getElementById('feed-split')?.lang==='en'),'return to English')
  const fullSettings={...preset,share:100,capacity:15,reactor:3000}
  for(const field of ['share','capacity','reactor'])await input(field,fullSettings[field])
  const full=await calculate('full',project,fullSettings)
  assert.ok(full.years.every(row=>row.product===0&&row.sold===0&&row.blower===0&&row.diverted===4500))
  pass('full-share-exclusive-ad')
  const limitedSettings={...fullSettings,capacity:5,reactor:0,cakeLimit:0,liquidLimit:0}
  for(const field of ['capacity','reactor','cakeLimit','liquidLimit'])await input(field,limitedSettings[field])
  const limited=await calculate('limited',project,limitedSettings)
  assert.equal(limited.firstShortfall,2031)
  const flags=await page(()=>document.getElementById('split-flags')?.dataset.flags.split(' '))
  for(const flag of ['adCapacity','reactor','cake','liquid'])assert.ok(flags.includes(flag),flag)
  assert.ok(limited.years.every(row=>row.spill===3000&&row.cakeOpen>0&&row.liquidOpen>0))
  assert.ok([limited,zero,full].every(result=>result.basis===base.basis))
  pass('spill-and-blocked-receivers')

  const raw=await download('split-save','OpenEnviro_Split.oecity','project.oecity')
  assert.ok([base,zero,full,limited].every(r=>r.recovery===hash(raw)))
  const pieces=raw.toString('utf8').split('\n')
  assert.equal(pieces.length,3)
  assert.equal(pieces[0],'OE-CITY/5')
  assert.equal(pieces[1],hash(pieces[2]))
  const {current,past,future}=JSON.parse(pieces[2])
  assert.deepEqual([current.doc.id,current.doc.revision,current.plant.buyer.name,past,future],[project,1,'Grower 03',[],[]])
  assert.deepEqual(Object.keys(current).sort(),['doc','facility','flow','plant','routing','tail'])
  pass('unchanged-city-recovery')

  await click('split-back')
  await click('city-home')
  await upload('city-copy-file',join(downloads,'project.oecity'))
  await click('city-restore')
  await click('city-approve')
  const reopened=await open()
  assert.notEqual(reopened,project)
  const fixture=join(out,'draft.json')
  await save('draft.json',{...base,basis:'0'.repeat(64)})
  await upload('split-file',fixture)
  await wait(()=>page(()=>document.getElementById('split-error')?.innerText),'wrong project refused')
  await absent()
  const forged=structuredClone(base)
  forged.years[0].ad.methane=-42
  forged.years[0].diverted=9000
  await save('draft.json',forged)
  await upload('split-file',fixture)
  await wait(()=>page(()=>document.getElementById('split-source')?.dataset.mode==='file'),'settings restored')
  await unlink(fixture)
  await absent()
  const restored=await calculate('restored',reopened,preset)
  assert.equal(restored.basis,base.basis)
  assert.deepEqual(restored.years,base.years)
  pass('restored-copy-recomputes-inputs')
  const version=await send('Browser.getVersion')
  assert.deepEqual(external,[])
  assert.deepEqual(exceptions,[])
  pass('no-external-requests-or-exceptions')
  await save('report.json',{schemaVersion:1,status:'PASS',scope:'REACT_FEED_SPLIT_BROWSER',checks,layout,
    project,reopened,revision:1,basis:base.basis,screenshots,files,browser:version.product,
    externalRequests:external.length,uncaughtExceptions:exceptions.length,humanParticipants:0})
}catch(e){
  const screen=browser&&await browser.send('Page.captureScreenshot',{format:'png'}).catch(()=>null)
  if(screen?.data)await writeFile(join(out,'failure.png'),Buffer.from(screen.data,'base64'))
  await save('failure.json',{status:'FAIL',checks,message:e.message,external,exceptions})
  throw e
}finally{
  if(browser)await browser.close()
  if(host&&host.exitCode===null){
    host.kill()
    await Promise.race([new Promise(r=>host.once('exit',r)),pause(2000)])
  }
  await writeFile(join(out,'host-stderr.log'),stderr)
}
