/** Real paired Web → Studio handoff in one disposable Chromium profile.
 * Pause the popup at about:blank so its network events are observed from
 * the first request. The real channel, user action, bytes and origin are used.
 */
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {join,resolve,relative,isAbsolute,sep} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {launchStudioBrowser} from './studio_startup.mjs'
import {createRpc} from '../../studios/browser_transport.mjs'

const [py,output,modules,...extra]=process.argv.slice(2)
assert.ok(py&&output&&modules&&isAbsolute(modules)&&!extra.length,
  'Usage: verify_handoff.mjs PYTHON NEW_EVIDENCE_DIRECTORY ABSOLUTE_MODULE_DIRECTORY')
const out=resolve(output), rel=relative(process.cwd(),out)
assert.ok(isAbsolute(rel)||rel.startsWith('..'+sep),'Keep evidence outside the checkout')
await mkdir(out)
const env=process.env,candidates=[env.OPENENVIRO_BROWSER,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];const executable=candidates.find(p=>p&&existsSync(p));assert.ok(executable,'No Chromium/Chrome/Edge found');
const checks=[],layouts=[],shots={},exceptions=[],external=new Set()
const pass=task=>{checks.push(task);console.log('WEB HANDOFF PASS:',task)}
async function until(operation,label,ms=45000){
  const end=Date.now()+ms
  do{
    const result=await operation()
    if(result)return result
    await wait(100)
  }while(Date.now()<end)
  throw Error('Timeout '+label)
}
const lit=JSON.stringify
function tab(send){
  async function run(expression){
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true})
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text)
    return r.result.value
  }
  const click=selector=>run(`(()=>{
    const el=document.querySelector(${lit(selector)})
    if(!el||el.disabled||!el.getClientRects().length)throw Error('Missing or unavailable '+${lit(selector)})
    el.click(); return true
  })()`)
  async function enable(){
    for(const domain of ['Page','Network','Runtime'])await send(domain+'.enable')
  }
  const ready=(expression,label)=>until(()=>run(expression),label)
  async function navigate(url,expression,label){
    const nav=await send('Page.navigate',{url})
    assert.ok(!nav.errorText,nav.errorText)
    await until(async()=>{
      try{return await run(expression)}
      catch(error){
        if(/Execution context was destroyed|Cannot find context/.test(error.message))return false
        throw error
      }
    },label)
  }
  async function shot(name,selector){
    await send('Page.bringToFront')
    await run(`(async()=>{
      await document.fonts.ready
      document.querySelector(${lit(selector)}).scrollIntoView({behavior:'instant',block:'start'})
      if(innerWidth<=400)scrollBy({top:-56,behavior:'instant'})
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    })()`)
    const bytes=Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64')
    assert.ok(bytes.length>1000&&bytes.readUInt32BE(0)===0x89504e47)
    await writeFile(join(out,name),bytes)
    shots[name]=createHash('sha256').update(bytes).digest('hex')
  }
  return {send,run,click,enable,ready,navigate,shot}
}
let browser,child,session,stdout='',stderr='',failure
const host=spawn(py,['-B','tools/science/studio/workspace.py','--no-browser','--modules',modules],
  {stdio:['ignore','pipe','pipe'],windowsHide:true})
host.on('error',err=>failure=err)
host.on('exit',()=>failure=Error('Studio stopped '+stderr))
host.stdout.on('data',s=>stdout=(stdout+s).slice(-4000))
host.stderr.on('data',s=>stderr=(stderr+s).slice(-4000))
try {
  const url=await until(()=>{
    if(failure)throw failure
    return stdout.match(/http:\/\/127\.0\.0\.1:\d+\/#[-_A-Za-z0-9]{43}/)?.[0]
  },'loopback host')
  const origin=new URL(url).origin
  const inspect=m=>{
    if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.text)
    if(m.method==='Network.requestWillBeSent'){
      const u=new URL(m.params.request.url)
      if(/^https?:$/.test(u.protocol)&&u.origin!==origin)external.add(u.origin)
    }
  }
  browser=await launchStudioBrowser(executable,out,m=>{
    if(child&&m.method==='Target.receivedMessageFromTarget'&&m.params.sessionId===session)child.receive(m.params.message)
    else inspect(m)
  })
  const studio=tab(browser.send)
  await studio.enable()
  await studio.navigate(url,'document.documentElement?.dataset.ready==="true"','Studio')
  await studio.click('#deskOpen')
  const desk=page=>studio.ready(`document.querySelector('#cityDesk[data-page="${page}"][aria-busy=false]')!==null`,page)
  await desk('home')
  const targets=async()=>(await browser.send('Target.getTargets')).targetInfos.filter(t=>t.type==='page').map(t=>t.targetId)
  const initial=await targets()
  await studio.run(`(()=>{
    const open=window.open
    window.open=(url,...args)=>{
      window.open=open
      window.__requestedPage=new URL(url,location.href).href
      return open.call(window,'about:blank',...args)
    }
  })()`)
  await studio.click('#city-web')
  const targetId=await until(async()=>(await targets()).find(t=>!initial.includes(t)),'new Web tab',15000)
  const destination=new URL(await studio.run('window.__requestedPage'))
  assert.equal(destination.origin,origin)
  assert.equal(destination.pathname,'/openenviro/')
  assert.ok(/^\?oe=[0-9a-f]{32}$/.test(destination.search)&&!destination.hash,'Unexpected Web pairing route')
  session=(await browser.send('Target.attachToTarget',{targetId,flatten:false})).sessionId
  child=createRpc(message=>browser.send('Target.sendMessageToTarget',{sessionId:session,message}).catch(e=>child.close(e)),inspect)
  const web=tab(child.request)
  await web.enable()
  await web.navigate(destination.href,'!!document.querySelector("#city-impact-open")','Web dashboard')
  assert.equal(await web.run('window.opener===null'),true)
  pass('isolated-web-tab')
  await web.click('#city-impact-open')
  await web.ready('!!document.querySelector("#city-impact-send")','paired city')
  await web.click('#city-impact-pin')
  await web.ready('!!document.querySelector("#city-impact-year")','pinned city')
  await web.click('#city-impact-edit')
  const amount=(key,side)=>`Number(document.querySelector('#city-impact-table tr[data-row="${key}"] [data-${side}]').getAttribute('data-${side}'))`
  const change=amount('generated','change')
  for(const [key,value] of Object.entries({basePopulation:'100000',growth:'0',baseWasteRate:'1',designYear:'2031'})){
    await web.run(`(()=>{
      const input=document.getElementById('city-${key}')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${lit(value)})
      input.dispatchEvent(new Event('input',{bubbles:true}))
    })()`)
  }
  await web.ready("document.querySelector('[data-oe-city-draft-status]')?.dataset.oeCityDraftStatus==='draft'",'city draft')
  assert.equal(await web.run(change),0)
  await web.click('#city-scenario > form button[type=submit]')
  await web.ready(`${change}!==0`,'recomputed shared city')
  const expected=250000*1.01*0.95*365/1000
  const actual=await web.run(`[${amount('generated','before')},${amount('generated','after')},${change}]`)
  for(const [i,value] of [expected,36500,36500-expected].entries())assert.ok(Math.abs(actual[i]-value)<1e-6,lit(actual))
  pass('pin-draft-apply-annual-change')
  const select=(id,value)=>web.run(`(()=>{
    const el=document.getElementById(${lit(id)})
    el.value=${lit(value)}
    el.dispatchEvent(new Event('change',{bubbles:true}))
  })()`)
  for(const [language,width,theme] of [['tr',320,'light'],['de',768,'dark'],['en',1280,'light']]){
    await select('oe-language-select',language)
    await select('oe-theme-select',theme)
    await web.send('Emulation.setDeviceMetricsOverride',{width,height:960,deviceScaleFactor:1,mobile:false})
    await web.ready(`innerWidth===${width} && document.documentElement.lang===${lit(language)}`,'localized width')
    await wait(120)
    const geometry=await web.run(`(()=>{
      const doc=document.documentElement,zone=document.querySelector('.oe-impact-city')
      return {scroll:doc.scrollWidth,width:doc.clientWidth,height:Math.min(...[...zone.querySelectorAll('button,a,select')].map(e=>e.getBoundingClientRect().height)),
        labels:document.getElementById('city-impact-year').labels.length, rows:zone.querySelectorAll('#city-impact-table tbody tr').length}
    })()`)
    assert.ok(geometry.scroll<=geometry.width+1&&geometry.height>=43&&geometry.labels===1&&geometry.rows===7,lit(geometry))
    layouts.push({language,viewport:width,theme,...geometry})
    if(width!==768)await web.shot('city-'+language+'.png','#city-impact-open')
  }
  pass('responsive-revision-comparison')
  const id='synthetic-start-medium'
  assert.equal(await web.run("document.querySelector('.oe-impact-city bdi').textContent"),id)
  await web.click('#city-impact-send')
  await desk('preview')
  const identity=async revision=>{
    const v=await studio.run('Object.assign({},document.getElementById("cityDesk").dataset)')
    assert.equal(v.project,id)
    assert.equal(v.revision,String(revision))
  }
  await identity(2)
  await web.ready("document.querySelector('#city-impact-status').textContent==='Review in Studio'",'verified receipt')
  await studio.click('#city-approve')
  await desk('project')
  await identity(2)
  pass('broadcast-city-approval')
  await studio.click('#city-connect-plant')
  await desk('preview')
  await identity(3)
  await studio.click('#city-approve')
  await desk('project')
  await identity(3)
  await studio.click('#city-impact')
  await studio.ready('!!document.querySelector("#impact-delta")','buyer comparison')
  const overview=await studio.run(`(()=>{
    const {project,revision}=document.getElementById('oe-compare').dataset
    const year=Number(document.getElementById('impact-year').value)
    const feed=Number(document.querySelector('#buyer-impact .oe-feed strong').dataset.value)
    return {project,revision,year,feed}
  })()`)
  assert.deepEqual(overview,{project:id,revision:'3',year:2031,feed:actual[1]})
  const results=await studio.run(`['before','after','lost','haul','disposal','delta'].map(k=>document.getElementById('impact-'+k).dataset.value)`)
  assert.deepEqual(results,['990325','1082725','44000','4400','44000','92400'])
  await studio.shot('paired.png','#buyer-impact')
  pass('paired-plant-costs')
  assert.equal(external.size,0)
  assert.deepEqual(exceptions,[])
  const report={schemaVersion:1,status:'PASS',scope:'REACT_CITY_STUDIO_HANDOFF',checks,layouts,shots,
    project:id,revision:3,year:2031,annual:actual,costs:results,externalRequests:external.size,uncaughtExceptions:exceptions.length,
    browser:(await browser.send('Browser.getVersion')).product}
  await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n')
  console.log('WEB HANDOFF PASS',checks.length)
} finally {
  host.kill()
  child?.close()
  await browser?.close()
}
