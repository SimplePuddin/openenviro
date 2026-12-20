/** Real Studio downloads and independent offline render/print checks on the paired module. */
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,mkdtemp,readFile,readdir,rename,unlink,writeFile} from 'node:fs/promises'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {launchStudioBrowser} from './studio_startup.mjs'

const [py,arg,modules,...rest]=process.argv.slice(2)
assert.ok(py&&arg&&modules&&isAbsolute(modules)&&!rest.length,'Usage: verify_municipal.mjs PYTHON NEW_EVIDENCE_DIR ABSOLUTE_MODULE_DIR')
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
const pass=label=>{checks.push(label);console.log('MUNICIPAL PASS:',label)}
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

// Municipal and worksheet archives have a fixed, uncompressed layout.
// Read in memory only. Byte equality with direct downloads checks all member data.
function members(raw) {
  const map=new Map()
  let offset=0
  while(raw.readUInt32LE(offset)===0x04034b50){
    const flags=raw.readUInt16LE(offset+6)
    assert.equal(flags&9,0)
    assert.equal(raw.readUInt16LE(offset+8),0)
    const length=raw.readUInt32LE(offset+18)
    assert.equal(raw.readUInt32LE(offset+22),length)
    const end=offset+30+raw.readUInt16LE(offset+26)
    const name=raw.subarray(offset+30,end).toString()
    assert.ok(name&&!map.has(name))
    const start=end+raw.readUInt16LE(offset+28)
    offset=start+length
    assert.ok(length&&offset<=raw.length)
    map.set(name,raw.subarray(start,offset))
  }
  assert.equal(raw.readUInt32LE(offset),0x02014b50)
  const trailer=raw.length-22
  assert.equal(raw.readUInt32LE(trailer),0x06054b50)
  assert.equal(raw.readUInt16LE(trailer+10),map.size)
  assert.equal(raw.readUInt32LE(trailer+16),offset)
  return map
}
function close(n,expected){
  if(expected==null)return assert.equal(n,'none')
  assert.ok(n!==''&&n!==null&&Number.isFinite(+n)&&
    Math.abs(Number(n)-expected)<=1e-8+Math.abs(expected)*1e-10,String(n)+' vs '+expected)
}
function inspect(archive,project){
  const parts=members(archive)
  assert.deepEqual([...parts.keys()].sort(),['analysis.xlsx','annual.csv','investment.json','manifest.json','project.oecity','report.html'])
  const study=JSON.parse(parts.get('investment.json').toString())
  const info=JSON.parse(parts.get('manifest.json').toString())
  assert.equal(study.schema,'oe-investment/1')
  assert.equal(study.id,project)
  assert.equal(study.revision,1)
  assert.equal(study.projectWritten,false)
  assert.equal(study.recovery,hash(parts.get('project.oecity')))
  assert.match(study.basis,/^[a-f0-9]{64}$/)
  assert.equal(info.schema,'oe-municipal/1')
  assert.equal(info.lang,'tr')
  assert.equal(info.focus,25)
  assert.equal(info.basis,study.basis)
  assert.equal(info.recovery,study.recovery)
  assert.equal(info.externalAcceptance,'NOT_ASSERTED')
  assert.deepEqual(info.files,Object.fromEntries([...parts].filter(([k])=>k!=='manifest.json').map(([k,data])=>[k,hash(data)])))
  assert.match(info.signature,/^[a-f0-9]{64}$/)
  assert.deepEqual(study.winners,{base:75,stress:0,regret:25})
  assert.deepEqual(study.plans.map(p=>p.share),[0,25,50,75,100])
  assert.deepEqual(study.plans[4].violations,[{code:'budget',year:null,excess:50000}])
  close(study.plans[1].regret,125546.41547385063)
  close(study.plans[3].base,4390668.410039721)
  close(study.plans[0].stress,4516369.887562654)
  for(const p of study.plans){
    assert.equal(p.years.length,10)
    for(const [i,row] of p.years.entries()){
      assert.equal(row.year,2031+i)
      close(row.accepted,4500)
      close(row.diverted,45*p.share)
      close(row.compost+row.diverted,row.accepted)
      if(!p.feasible)assert.equal(row.costs,null)
    }
  }
  return {parts,study,signature:info.signature}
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
      window.scrollTo({top:0,behavior:'instant'})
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
    assert.equal(initial.blank,23)
    await absent()
    return initial.project
  }
  async function absent(){
    await wait(()=>page(()=>!document.querySelector('#invest-results,#invest-download,#municipal-actions')),'no stale result or download')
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
    // Each click has a private inbox. A late file from a previous click
    // must never become evidence for a restored city or another locale.
    const inbox=await mkdtemp(join(out,'incoming-'))
    const src=join(inbox,original),dest=join(downloads,name)
    assert.ok(!existsSync(dest),'Evidence already exists: '+name)
    await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:inbox})
    assert.ok(!existsSync(src),'Unexpected file before click: '+original)
    await click(id)
    // Chromium presents the final name only after the download has completed.
    // A Windows scanner can briefly retain a handle after the rename.
    await wait(async()=>{
      const message=await page(()=>document.getElementById('municipal-error')?.innerText)
      if(message)throw Error('Download failed: '+message)
      try{await rename(src,dest);return true}
      catch(error){if(['ENOENT','EBUSY','EPERM','EACCES'].includes(error.code))return false;throw error}
    },'browser download '+original,60000)
    const bytes=await readFile(dest)
    assert.ok(bytes.length>0&&bytes.length<=24*1024*1024)
    files['downloads/'+name]=hash(bytes)
    return bytes
  }
  async function locale(lang){
    await choose('lang',lang)
    await wait(()=>page(l=>document.getElementById('investment')?.lang===l,lang),'language '+lang)
  }
  async function calculation(selected){
    await absent()
    await click('invest-calculate')
    await wait(async()=>{
      const failure=await page(()=>document.getElementById('invest-error')?.innerText)
      if(failure)throw Error(failure)
      return enabled('municipal-html')
    },'new results for report',60000)
    await selection(selected)
  }
  async function selection(selected){
    await wait(()=>page(s=>document.getElementById('municipal-actions')?.dataset.focus===String(s)&&
      document.querySelector('#invest-plans button[aria-pressed=true]')?.closest('tr').dataset.share===String(s),selected),
      'selected plan '+selected)
    assert.ok(await page(()=>{
      const consent=document.getElementById('municipal-consent')
      return !consent.checked&&!!consent.labels?.[0]?.textContent.trim()&&document.getElementById('municipal-zip')?.disabled
    }),'fresh explicit consent for private data')
  }
  async function allowPrivate(){
    await focus('municipal-consent')
    await keypress(' ','Space',32)
    await wait(()=>enabled('municipal-zip'),'package consent')
  }
  async function report(format,name){
    return download('municipal-'+format,'OpenEnviro_Municipal.'+format,name)
  }

  const project=await open()
  await locale('tr')
  await click('invest-preset')
  await calculation(25)
  pass('approved-project-keyboard')
  for(const choice of [100,25]){
    await allowPrivate()
    await page(s=>document.querySelector('#invest-plans tr[data-share="'+s+'"] button').click(),choice)
    await selection(choice)
  }
  pass('focus-and-private-consent')

  const html=await report('html','report-tr.html')
  const csv=await report('csv','annual.csv')
  const xlsx=await report('xlsx','analysis.xlsx')
  assert.equal(csv.subarray(0,3).toString('hex'),'efbbbf')
  const rows=csv.subarray(3).toString().trimEnd().split(/\r?\n/)
  assert.equal(rows.length,51)
  for(const heading of ['share_pct','year','accepted_t','pv_base_eur','signature'])assert.ok(rows[0].includes(heading),heading)
  const sheets=members(xlsx)
  assert.ok(sheets.has('xl/workbook.xml')&&sheets.has('[Content_Types].xml'))
  assert.ok([...sheets.keys()].filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/.test(k)).length>=5)
  pass('standalone-html-csv-xlsx')

  await allowPrivate()
  const original=await report('zip','teaching.zip')
  const {parts,study,signature}=inspect(original,project)
  const raw=await download('invest-save','OpenEnviro_Investment.oecity','project.oecity')
  for(const [member,data] of [['report.html',html],['annual.csv',csv],['analysis.xlsx',xlsx],['project.oecity',raw]]){
    assert.equal(hash(parts.get(member)),hash(data),'standalone bytes for '+member)
  }
  assert.ok(rows.slice(1).every(row=>row.includes(signature)))
  assert.ok(xlsx.includes(signature))
  pass('exact-package-members')
  for(const lang of ['en','de']){
    await locale(lang)
    await report('html','report-'+lang+'.html')
  }
  await locale('tr')
  await input('horizon',20)
  await calculation(0)
  assert.ok(await page(()=>[...document.querySelectorAll('#invest-plans tr[data-feasible=false]')].length===5))
  await report('html','rejected.html')
  pass('rejected-plans-no-ranking')
  await input('budget','-1')
  await click('invest-calculate')
  await wait(()=>page(()=>document.getElementById('invest-error')?.innerText),'invalid form')
  await absent()
  pass('changed-input-invalidates')

  await click('invest-back')
  await click('city-home')
  await upload('city-copy-file',join(downloads,'project.oecity'))
  await click('city-restore')
  await click('city-approve')
  const reopened=await open()
  assert.notEqual(reopened,project)
  await click('invest-preset')
  await calculation(25)
  const bad=Buffer.from(original)
  const index=bad.indexOf(html)
  assert.ok(index>0)
  bad[index+Math.floor(html.length/2)]^=1
  const fixture=join(out,'changed.zip')
  await writeFile(fixture,bad)
  await upload('municipal-file',fixture)
  await wait(()=>page(()=>document.getElementById('invest-error')?.innerText),'modified HTML refused',60000)
  await absent()
  await unlink(fixture)
  pass('tampered-report-refused')
  await input('budget','1')
  await upload('municipal-file',join(downloads,'teaching.zip'))
  await wait(()=>page(()=>document.getElementById('invest-source')?.dataset.mode==='verified'&&
    document.getElementById('invest-budget')?.value==='450000'),'verified replay',60000)
  await absent()
  await calculation(25)
  await allowPrivate()
  const copy=inspect(await report('zip','restored.zip'),reopened)
  assert.equal(copy.signature,signature)
  assert.equal(copy.study.basis,study.basis)
  assert.notEqual(copy.study.recovery,study.recovery)
  assert.deepEqual(copy.study.plans,study.plans)
  pass('restored-city-recomputed')

  // Open the real exported files in the browser with network access disabled.
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
  async function offline(name){
    const url=pathToFileURL(join(downloads,name)).href
    const navigated=await send('Page.navigate',{url})
    assert.ok(!navigated.errorText,navigated.errorText)
    await wait(async()=>{
      try{return await page(u=>location.href===u&&document.readyState==='complete',url)}
      catch(error){
        if(/Execution context was destroyed|Cannot find context/.test(error.message))return false
        throw error
      }
    },name)
    return page(()=>{
      const get=id=>document.getElementById(id)
      const rows=selector=>[...document.querySelectorAll(selector)].map(el=>({...el.dataset}))
      const rendered=id=>get(id)?.getBoundingClientRect().height>0
      return {lang:document.documentElement.lang,body:{...document.body.dataset},
        static:!document.querySelector('script,iframe,object,embed,form,[src],link[rel=stylesheet]')&&
          !!document.querySelector('meta[http-equiv="Content-Security-Policy" i]'),
        sections:['executive','comparison','sensitivity','process','annual','method','sources','sankey'].every(rendered),
        finance:rendered('finance'),method:get('method')?.innerText,signature:get('signature')?.innerText.trim(),
        winners:['base','stress','regret'].map(k=>get('winner-'+k)?.dataset.share),
        plans:rows('#plans tbody tr[data-share]'),years:rows('#years tbody tr[data-year]'),
        cuts:rows('#cuts tbody tr[data-cut]'),inputs:rows('#inputs tr[data-key]'),flows:{...get('sankey')?.dataset}}
    })
  }
  const rejected=await offline('rejected.html')
  assert.equal(rejected.lang,'tr')
  assert.equal(rejected.body.focus,'0')
  assert.deepEqual(rejected.winners,['none','none','none'])
  assert.equal(rejected.plans.length,5)
  assert.ok(rejected.plans.every(row=>row.feasible==='false'&&row.base==='none'&&row.regret==='none'))
  assert.equal(rejected.years.length,20)
  assert.ok(rejected.years.every(row=>row.pv==='none'&&row.delta==='none'))
  const localized=new Set()
  for(const language of ['en','de','tr']){
    const doc=await offline('report-'+language+'.html')
    assert.equal(doc.lang,language)
    assert.equal(doc.body.schema,'oe-municipal/1')
    assert.equal(doc.body.focus,'25')
    assert.equal(doc.body.signature,signature)
    assert.equal(doc.signature,signature)
    assert.ok(doc.static&&doc.sections&&doc.finance&&doc.method,language+' visible sections, charts and static HTML')
    localized.add(doc.method)
    assert.deepEqual(doc.winners,['75','0','25'])
    assert.equal(doc.inputs.length,23)
    for(const [key,value] of Object.entries(study.settings))close(doc.inputs.find(x=>x.key===key)?.value,value)
    assert.equal(doc.plans.length,5)
    for(const [i,p] of study.plans.entries()){
      assert.equal(doc.plans[i].feasible,String(p.feasible))
      for(const key of ['share','capex','base','stress','regret'])close(doc.plans[i][key],p[key])
    }
    assert.deepEqual(doc.cuts.map(row=>+row.cut),[0,79.9,80,80.1,100])
    assert.deepEqual(doc.cuts.map(row=>row.regret),['75','25','25','0','0'])
    close(doc.cuts[2].gap,155.06204908210202)
    close(doc.cuts[2].loss,study.plans[1].regret)
    close(doc.cuts[2].cost,study.plans[1].stress)
    close(doc.flows.accepted,45000)
    close(doc.flows.diverted,11250)
    close(doc.flows.compost,33750)
    assert.equal(doc.years.length,10)
    for(const [i,row] of doc.years.entries()){
      const year=study.plans[1].years[i]
      close(row.year,year.year)
      close(row.common,year.common)
      close(row.sold,year.sold)
      close(row.net,year.netElectric)
      close(row.pv,year.costs.pvBase)
      close(row.delta,year.costs.pvBase-study.plans[0].years[i].costs.pvBase)
    }
    for(const w of [320,768,1280]){
      await width(w)
      const info=await page(async()=>{
        await document.fonts.ready
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        const d=document.documentElement
        return {language:d.lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
          tables:document.querySelectorAll('table').length,charts:document.querySelectorAll('svg').length}
      })
      assert.equal(info.width,w)
      assert.ok(info.scrollWidth<=info.clientWidth&&info.charts>=2&&info.tables>=3,JSON.stringify(info))
      layout.push(info)
      if(w===({tr:320,en:1280,de:768})[language])await shot('municipal-'+language+'.png')
    }
  }
  assert.equal(localized.size,3)
  pass('localized-report-replay')
  assert.equal(layout.length,9)
  pass('nine-responsive-layouts')
  await send('Emulation.setEmulatedMedia',{media:'print'})
  const pdf=Buffer.from((await send('Page.printToPDF',{printBackground:true,preferCSSPageSize:true,
    paperWidth:8.2677,paperHeight:11.6929,displayHeaderFooter:false})).data,'base64')
  assert.ok(pdf.subarray(0,5).toString()==='%PDF-'&&pdf.subarray(-32).includes('%%EOF'))
  const pdfPages=pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length??0
  assert.ok(pdfPages>=2)
  await writeFile(join(downloads,'municipal.pdf'),pdf)
  files['downloads/municipal.pdf']=hash(pdf)
  pass('printable-pdf')
  const version=await send('Browser.getVersion')
  assert.deepEqual(external,[])
  assert.deepEqual(exceptions,[])
  pass('no-external-requests-or-exceptions')
  await save('report.json',{schemaVersion:1,status:'PASS',scope:'MUNICIPAL_BROWSER',checks,layout,
    project,reopened,revision:1,basis:study.basis,signature,pdfPages,screenshots,files,browser:version.product,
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
