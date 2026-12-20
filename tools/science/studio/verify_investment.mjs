/** Local React comparison of five investment choices, including rejected alternatives. Browser and downloaded evidence only. */
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,mkdtemp,readFile,readdir,unlink,writeFile} from 'node:fs/promises'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {launchStudioBrowser} from './studio_startup.mjs'

const [py,arg,modules,...rest]=process.argv.slice(2)
assert.ok(py&&arg&&modules&&isAbsolute(modules)&&!rest.length,'Usage: verify_investment.mjs PYTHON NEW_EVIDENCE_DIR ABSOLUTE_MODULE_DIR')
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
const pass=label=>{checks.push(label);console.log('INVESTMENT PASS:',label)}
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

// Independent replay of the teaching city. The upstream sorting line admits
// 4,500 t each year, operating for 300 days. Full-scale gas, blower and
// digestate values follow the PR42U elemental and electrical balance.
const preset={horizon:10,rate:5,budget:450000,capital:250,fixed:4000,compostCost:24,adCost:18,disposal:22,
  digestate:5,sale:20,power:0.22,stress:80,methaneCap:40000,sideLimit:3,capacity:15,reactor:2000,
  cakeLimit:2000,liquidLimit:3000,conversion:60,capture:90,chp:80,water:0.1,aux:25}
const objectives=['base','stress','regret']
function near(observed,expected,field){
  assert.ok(Number.isFinite(observed)&&Number.isFinite(expected)&&
    Math.abs(observed-expected)<=1e-8+1e-12*Math.abs(expected),field+' '+observed+' vs '+expected)
}
function audit(report,id,settings){
  assert.equal(report.schema,'oe-investment/1')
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
  assert.deepEqual([report.firstYear,report.endYear,report.lastYear,report.days],[2031,2030+settings.horizon,2050,300])
  assert.deepEqual(report.years,Array.from({length:20},(_,i)=>2031+i))
  assert.equal(report.assumptions.priceYear,2031)
  assert.equal(report.assumptions.externalAcceptance,'NOT_ASSERTED')
  assert.equal(report.assumptions.process.parity,'PYTHON_TYPESCRIPT_DAILY_SDK_OUTPUTS')
  assert.equal(report.units.money,'EUR')
  assert.deepEqual(report.plans.map(p=>p.share),[0,25,50,75,100])
  const eligible=[]
  for(const p of report.plans){
    const ratio=p.share/100,volume=2000*ratio,capex=volume*settings.capital
    near(p.volume,volume,'working volume')
    near(p.capex,capex,'time-zero capital')
    assert.equal(p.years.length,settings.horizon)
    const violations=new Map()
    if(capex>settings.budget)violations.set('budget',{year:null,excess:capex-settings.budget})
    const expected=[]
    let opening=0,used=0
    const totals={common:0,emitted:0,netElectric:0,sold:0,diverted:0}
    for(const [i,y] of p.years.entries()){
      const year=2031+i,diverted=4500*ratio,compost=4500-diverted
      const available=opening+compost*0.525,sold=Math.min(2200,available)
      opening=Math.min(100,available-sold)
      const common=23240+compost*0.5*0.7/0.6*0.1+(available-sold-opening)
      used+=1.375*common
      const netElectric=538789.137685874*ratio-2417.7527025646223*(1-ratio)
      const cake=1887.515304743125*ratio,liquid=2420.0612189725*ratio
      const side=2.871904940014773*ratio,emitted=30736.767233632636*ratio
      for(const [k,v] of Object.entries({year,accepted:4500,diverted,compost,volume,common,emitted,netElectric,
        sold,cake,liquid,side,closing:opening,remaining:500000-used,designMargin:500000-1.1*used})){
        near(y[k],v,p.share+'% '+year+' '+k)
      }
      for(const k of Object.keys(totals))totals[k]+=y[k]
      const flags=[]
      for(const [code,excess] of Object.entries({reactor:volume-settings.reactor,side:side-settings.sideLimit,
        methane:emitted-settings.methaneCap,full:used-500000,reserve:used*1.1-500000})){
        if(excess>0){
          flags.push(code)
          if(!violations.has(code))violations.set(code,{year,excess})
        }
      }
      assert.deepEqual([...y.flags].sort(),flags.sort())
      const processing=diverted*settings.adCost+compost*settings.compostCost
      const fixed=volume?settings.fixed:0,disposal=common*settings.disposal,digestate=(cake+liquid)*settings.digestate
      const sales=sold*settings.sale,electric=netElectric*settings.power
      const stressElectric=electric>0?electric*(1-settings.stress/100):electric
      const gross=fixed+processing+disposal+digestate-sales
      const base=gross-electric,stress=gross-stressElectric,factor=(100/(100+settings.rate))**(i+1)
      expected.push({fixed,processing,disposal,digestate,sales,electric,stressElectric,base,stress,factor,
        pvBase:base*factor,pvStress:stress*factor})
    }
    for(const [k,v] of Object.entries(totals))near(p[k],v,k)
    assert.deepEqual(p.violations.map(v=>v.code).sort(),[...violations.keys()].sort())
    for(const v of p.violations){
      const first=violations.get(v.code)
      assert.equal(v.year,first.year)
      near(v.excess,first.excess,v.code)
    }
    assert.equal(p.feasible,violations.size===0)
    if(!p.feasible){
      for(const k of objectives)assert.equal(p[k],null)
      assert.ok(p.years.every(y=>y.costs===null))
      continue
    }
    for(const [i,row] of expected.entries()){
      for(const [k,v] of Object.entries(row))near(p.years[i].costs[k],v,p.share+'% year '+(2031+i)+' '+k)
    }
    const base=expected.reduce((n,y)=>n+y.pvBase,capex)
    const stress=expected.reduce((n,y)=>n+y.pvStress,capex)
    near(p.base,base,'PV base')
    near(p.stress,stress,'PV stress')
    eligible.push({share:p.share,base,stress})
  }
  const best=k=>eligible.reduce((a,p)=>!a||p[k]<a[k]?p:a,null)
  for(const p of eligible){
    p.regret=Math.max(p.base-best('base').base,p.stress-best('stress').stress)
    near(report.plans.find(plan=>plan.share===p.share).regret,p.regret,'maximum regret')
  }
  for(const k of objectives)assert.equal(report.winners[k],best(k)?.share??null)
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
      document.getElementById('invest-results').scrollIntoView({block:'start',behavior:'instant'})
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
  assert.equal(await page(()=>!!document.getElementById('desk-investment')),false)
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
    await focus('desk-investment')
    await keypress(' ','Space',32)
    await wait(()=>enabled('invest-preset'),'investment editor')
    const initial=await page(()=>{
      const {project,revision}=document.getElementById('cityDesk').dataset
      return {project,revision,mode:document.getElementById('invest-source').dataset.mode,
        blank:[...document.querySelectorAll('#investment input:not([type=file])')].filter(e=>e.value==='').length}
    })
    assert.equal(initial.revision,'1')
    assert.match(initial.project,/^city-[0-9a-f]{20}$/)
    assert.equal(initial.mode,'empty')
    assert.equal(initial.blank,Object.keys(preset).length)
    await absent()
    return initial.project
  }
  async function absent(){
    await wait(()=>page(()=>!document.querySelector('#invest-results, #invest-download')),'no stale result or download')
  }
  async function input(name,v){
    const id='invest-'+name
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
    // Repeated exports have the same browser filename. Accept only this click's file.
    const inbox=await mkdtemp(join(out,'incoming-'))
    const src=join(inbox,original),dest=join(downloads,name)
    assert.ok(!existsSync(dest),'Evidence already exists: '+name)
    await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:inbox})
    assert.ok(!existsSync(src),'Unexpected file before click: '+original)
    await click(id)
    // Chromium publishes the final name after completion. Windows can briefly lock it.
    const bytes=await wait(async()=>{
      try{return await readFile(src)}
      catch(error){if(['ENOENT','EBUSY','EPERM','EACCES'].includes(error.code))return false;throw error}
    },'browser download '+original)
    assert.ok(bytes.length>0&&bytes.length<=4*1024*1024)
    // Never replace evidence, even if the destination appeared after the preflight.
    await writeFile(dest,bytes,{flag:'wx'})
    assert.deepEqual(await readFile(dest),bytes)
    files['downloads/'+name]=hash(bytes)
    return bytes
  }
  async function displayed(report){
    const visible=await page(keys=>{
      const locale=document.getElementById('investment').lang
      const winners=keys.map(k=>{
        const el=document.getElementById('invest-'+k)
        if(!el?.textContent.trim()||!el.getClientRects().length)throw Error('Missing winner card '+k)
        const n=el.dataset.share
        const expected=n==='none'?'—':locale==='tr'?'%'+n:n+' %'
        if(el.querySelector('strong')?.innerText!==expected)throw Error('Visible share differs: '+k)
        return el.dataset.share
      })
      const rows=[...document.querySelectorAll('#invest-plans tbody tr[data-share]')].map(el=>{
        if(!el.getClientRects().length||!el.innerText.trim())throw Error('Hidden alternative')
        if(el.dataset.feasible==='true'){
          const fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:2})
          for(const [i,k] of keys.entries()){
            const amount=fmt.format(Number(el.dataset[k]))+' €'
            if(el.cells[i+2].textContent.trim()!==amount)throw Error('Visible cost differs: '+k)
          }
        }else if(!el.querySelector('td[colspan="3"]')?.innerText?.trim())throw Error('Missing reason')
        return {...el.dataset}
      })
      return {winners,rows}
    },objectives)
    assert.deepEqual(visible.winners,objectives.map(k=>String(report.winners[k]??'none')))
    assert.equal(visible.rows.length,5)
    for(const p of report.plans){
      const row=visible.rows.find(v=>v.share===String(p.share))
      assert.equal(row.feasible,String(p.feasible))
      assert.deepEqual(row.flags.split(' ').filter(Boolean).sort(),p.violations.map(v=>v.code).sort())
      for(const k of objectives)assert.equal(row[k],String(p[k]??'none'))
    }
  }
  async function calculate(name,id,settings){
    await absent()
    await click('invest-calculate')
    await wait(async()=>{
      const failure=await page(()=>document.getElementById('invest-error')?.innerText)
      if(failure)throw Error(failure)
      return enabled('invest-download')
    },'fresh '+name+' report',60000)
    const bytes=await download('invest-download','OpenEnviro_Investment.json',name+'.json')
    const result=JSON.parse(bytes.toString('utf8'))
    audit(result,id,settings)
    await displayed(result)
    return result
  }
  async function teaching(){
    await click('invest-preset')
    await wait(()=>page(()=>document.getElementById('invest-source')?.dataset.mode==='preset'),'explicit example')
    await absent()
  }
  async function advanced(){
    await page(()=>{
      const details=document.getElementById('invest-advanced')
      if(!details.open)details.querySelector('summary').click()
    })
    await wait(()=>enabled('invest-reactor'),'engineering limits')
  }

  const project=await open()
  await click('invest-calculate')
  await wait(()=>page(()=>document.activeElement?.id==='invest-horizon'&&
    document.getElementById('invest-horizon')?.getAttribute('aria-invalid')==='true'&&
    document.getElementById('invest-error')?.innerText),'blank settings require explicit input')
  await absent()
  pass('approved-project-keyboard-empty')
  await teaching()
  const base=await calculate('preset',project,preset)
  assert.deepEqual(base.winners,{base:75,stress:0,regret:25})
  assert.deepEqual(base.plans[4].violations,[{code:'budget',year:null,excess:50000}])
  pass('preset-five-plan-ledger')

  for(const [share,year] of [[50,2040],[100,2032],[25,2031]]){
    await page(s=>document.querySelector('#invest-plans tbody tr[data-share="'+s+'"] button').click(),share)
    await wait(()=>page(s=>document.getElementById('invest-detail')?.dataset.share===String(s),share),'selected plan')
    await choose('invest-year',year)
    await wait(()=>page(([s,y])=>{
      const d=document.getElementById('invest-detail')
      return d.dataset.share===String(s)&&d.dataset.year===String(y)&&d.getClientRects().length&&d.innerText.includes(y)
    },[share,year]),'selected cash flow '+year)
    const selected=base.plans.find(p=>p.share===share).years.find(r=>r.year===year)
    await page(row=>{
      const pressed=document.querySelectorAll('#invest-plans button[aria-pressed=true]')
      const detail=document.getElementById('invest-detail')
      if(pressed.length!==1||pressed[0].closest('tr').dataset.share!==detail.dataset.share)
        throw Error('Selected share does not match details')
      const ledgers=[...detail.querySelectorAll('dl')]
      if(ledgers.length!==(row.costs?2:1))throw Error('Wrong annual ledgers')
      const fmt=new Intl.NumberFormat(document.getElementById('investment').lang,{maximumFractionDigits:2})
      const has=(panel,n,unit)=>[...panel.querySelectorAll('dd')].some(e=>e.innerText===fmt.format(n)+' '+unit)
      if(!has(ledgers[0],row.diverted,'t')||!has(ledgers[0],row.remaining,'m³')||
        !has(ledgers[0],row.netElectric,'kWh'))throw Error('Displayed annual flows differ')
      if(row.costs&&(!has(ledgers[1],row.costs.pvBase,'€')||!has(ledgers[1],row.costs.pvStress,'€')))
        throw Error('Displayed annual costs differ')
    },selected)
    await displayed(base)
  }
  pass('annual-plan-selection')

  const titles=new Set()
  for(const language of ['en','tr','de']){
    await choose('lang',language)
    await wait(()=>page(l=>document.getElementById('investment')?.lang===l,language),'language '+language)
    const title=await page(()=>document.getElementById('invest-title').innerText)
    assert.ok(title.trim()&&!titles.has(title))
    titles.add(title)
    await displayed(base)
    await advanced()
    const fields=await page(()=>{
      const root=document.getElementById('investment')
      const ids=[...root.querySelectorAll('[id]')].map(e=>e.id)
      if(new Set(ids).size!==ids.length)throw Error('Duplicate investment element ID')
      return [...root.querySelectorAll('input[type=text]')].map(input=>{
        const help=document.getElementById(input.getAttribute('aria-describedby'))
        if(!input.labels?.[0]?.innerText?.trim()||!help?.innerText?.trim()||!input.getClientRects().length)
          throw Error('Missing label or range for '+input.name)
        return input.name
      })
    })
    assert.deepEqual(fields.sort(),Object.keys(preset).sort())
    for(const w of [320,768,1280]){
      await width(w)
      const info=await page(async()=>{
        await document.fonts.ready
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        const d=document.documentElement,root=document.getElementById('investment')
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
      if(w===({en:1280,tr:320,de:768})[language])await shot('invest-'+language+'.png')
    }
  }
  await send('Emulation.setEmulatedMedia',{media:'print'})
  assert.ok(await page(()=>!!document.getElementById('invest-results')?.getClientRects().length&&
    !document.getElementById('invest-download')?.getClientRects().length),'print results remain visible without interactive controls')
  await send('Emulation.setEmulatedMedia',{media:'screen'})
  pass('localized-layouts-and-print')

  await input('budget','-1')
  await click('invest-calculate')
  await wait(()=>page(()=>document.getElementById('invest-budget')?.getAttribute('aria-invalid')==='true'&&
    document.activeElement?.id==='invest-budget'&&document.getElementById('invest-error')?.innerText),'invalid budget')
  await absent()
  pass('invalid-edit-clears-results')

  await teaching()
  await input('power','0,01')
  const low=await calculate('price',project,{...preset,power:0.01})
  assert.deepEqual(low.winners,{base:0,stress:0,regret:0})
  pass('export-price-reversal')

  await choose('lang','en')
  await wait(()=>page(()=>document.getElementById('investment')?.lang==='en'),'English editor')
  await teaching()
  await advanced()
  for(const name of ['reactor','sideLimit','methaneCap'])await input(name,0)
  const limited=await calculate('limited',project,{...preset,reactor:0,sideLimit:0,methaneCap:0})
  assert.deepEqual(limited.plans.filter(p=>p.feasible).map(p=>p.share),[0])
  pass('capacity-and-emission-limits')

  await teaching()
  await input('horizon',20)
  const rejected=await calculate('rejected',project,{...preset,horizon:20})
  assert.deepEqual(rejected.winners,{base:null,stress:null,regret:null})
  assert.ok(rejected.plans.every(p=>p.violations.some(v=>v.code==='full'&&v.year===2046)))
  pass('no-feasible-horizon')

  const raw=await download('invest-save','OpenEnviro_Investment.oecity','project.oecity')
  assert.ok([base,low,limited,rejected].every(r=>r.basis===base.basis&&r.recovery===hash(raw)))
  const pieces=raw.toString('utf8').split('\n')
  assert.equal(pieces.length,3)
  assert.equal(pieces[0],'OE-CITY/5')
  assert.equal(pieces[1],hash(pieces[2]))
  const {current,past,future}=JSON.parse(pieces[2])
  assert.deepEqual([current.doc.id,current.doc.revision,current.plant.buyer.name,past,future],[project,1,'Grower 03',[],[]])
  assert.deepEqual(Object.keys(current).sort(),['doc','facility','flow','plant','routing','tail'])
  pass('unchanged-city-recovery')

  await click('invest-back')
  await click('city-home')
  await upload('city-copy-file',join(downloads,'project.oecity'))
  await click('city-restore')
  await click('city-approve')
  const reopened=await open()
  assert.notEqual(reopened,project)
  const fixture=join(out,'draft.json')
  for(const invalid of [
    {...base,basis:'0'.repeat(64)},
    {...base,schema:'oe-investment/2'},
    {...base,settings:{...base.settings,budget:'1000000000000.000001'}},
    {...base,settings:{...base.settings,unexpected:'0'}},
  ]){
    // Each refusal must clear the previous status and withhold the download.
    await teaching()
    await wait(()=>page(()=>!document.getElementById('invest-error')),'fresh settings')
    await save('draft.json',invalid)
    await upload('invest-file',fixture)
    await wait(()=>page(()=>document.getElementById('invest-error')?.innerText),'incompatible file refused')
    await absent()
  }
  const forged=structuredClone(base)
  forged.plans[0].base=-12345
  forged.winners.base=100
  forged.plans[4].feasible=true
  await input('budget','1')
  await save('draft.json',forged)
  await upload('invest-file',fixture)
  await wait(()=>page(()=>document.getElementById('invest-source')?.dataset.mode==='file'&&
    document.getElementById('invest-budget')?.value==='450000'),'settings restored')
  await unlink(fixture)
  await absent()
  const restored=await calculate('restored',reopened,preset)
  assert.equal(restored.basis,base.basis)
  assert.deepEqual(restored.plans,base.plans)
  assert.deepEqual(restored.winners,base.winners)
  pass('restored-copy-recomputes-inputs')
  const version=await send('Browser.getVersion')
  assert.deepEqual(external,[])
  assert.deepEqual(exceptions,[])
  pass('no-external-requests-or-exceptions')
  await save('report.json',{schemaVersion:1,status:'PASS',scope:'INVESTMENT_BROWSER',checks,layout,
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
