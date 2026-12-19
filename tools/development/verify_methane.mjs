/** Additive, offline-capable production browser gate for the selected-year methane trace.
 * Uses an isolated profile, a local asset allowlist and actual downloaded files. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {extname, isAbsolute, join, relative, resolve, sep} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {launchStudioBrowser} from '../science/studio/studio_startup.mjs'
import {verifyEngineeringArchiveBytes} from '../engineering_workspace_browser_checks.mjs'

assert.equal(process.argv.length, 3, 'Usage: node tools/development/verify_methane.mjs NEW_EVIDENCE_DIRECTORY')
const out = resolve(process.argv[2]), rel = relative(process.cwd(), out)
assert.ok(isAbsolute(rel) || rel.startsWith('..'+sep), 'Keep evidence outside checkout')
const env = process.env
const executable = [env.OPENENVIRO_BROWSER,
  ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.LOCALAPPDATA].filter(Boolean)
    .flatMap(p => [join(p,'Google','Chrome','Application','chrome.exe'), join(p,'Microsoft','Edge','Application','msedge.exe')]),
  '/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(p => p && existsSync(p))
assert.ok(executable, 'No local Chromium, Chrome or Edge found')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const dist = resolve('apps/web/dist')
const shell = JSON.parse(await readFile(join(dist,'openenviro-shell.json'),'utf8'))
assert.match(shell.version, /^[0-9a-f]{32}$/)
const assets = new Map()
for (const {path,sha256,size} of shell.entries) {
  assert.match(path, /^[\w@.-]+(?:\/[\w@.-]+)*$/)
  assert.ok(!path.split('/').some(p => p.startsWith('.')) && !assets.has(path))
  const bytes = await readFile(join(dist,path))
  assert.equal(bytes.length,size)
  assert.equal(sha(bytes),sha256)
  assets.set(path,bytes)
}
for (const path of ['openenviro-shell.json','sw.js']) assets.set(path,await readFile(join(dist,path)))
const types = {'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.webmanifest':'application/manifest+json',
  '.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json','.txt':'text/plain'}
const server = createServer((req,res) => {
  const path = new URL(req.url,'http://127.0.0.1').pathname
  const name = path.slice('/openenviro/'.length) || 'index.html'
  if (!path.startsWith('/openenviro/') || !assets.has(name)) return res.writeHead(404).end()
  res.writeHead(200,{'Cache-Control':'no-store','Content-Type':types[extname(name)] || 'application/octet-stream'}).end(assets.get(name))
})

const checks = [], layouts = [], files = {}, errors = []
const pass = task => { checks.push(task); console.log('METHANE PASS',task) }
const lit = JSON.stringify
let browser
const send = (method,params) => browser.send(method,params)
async function evaluate(expression) {
  const r = await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true})
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
async function until(test,label,timeout=20000) {
  const end = Date.now()+timeout
  while (Date.now()<end) {
    if (errors.length) throw Error(errors[0])
    try {
      const value = await test()
      if (value) return value
    } catch (e) {
      if (e.code!=='ENOENT' && !/Execution context was destroyed|Cannot find context/.test(e.message)) throw e
    }
    await wait(60)
  }
  throw Error('Timeout '+label)
}
const ready = expression => until(() => evaluate(expression),expression)
const visible = selector => ready(`!!document.querySelector(${lit(selector)})?.getClientRects().length`)
const click = async selector => {
  await visible(selector)
  await evaluate(`(() => {
    const e=document.querySelector(${lit(selector)})
    if(e.disabled) throw Error('Disabled '+e.outerHTML.slice(0,100))
    e.click()
  })()`)
}
const change = async (id,value) => {
  await evaluate(`(() => {
    const e=document.getElementById(${lit(id)})
    if(!e || e.disabled) throw Error('Missing or disabled '+${lit(id)})
    const select=e instanceof HTMLSelectElement
    Object.getOwnPropertyDescriptor(select?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${lit(value)})
    e.dispatchEvent(new Event(select?'change':'input',{bubbles:true}))
  })()`)
  await ready(`document.getElementById(${lit(id)})?.value===${lit(value)}`)
}
async function key(selector,code,n) {
  await visible(selector)
  await evaluate(`document.querySelector(${lit(selector)}).focus()`)
  await ready(`document.activeElement.matches(${lit(selector)})`)
  for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,code,key:code,windowsVirtualKeyCode:n,nativeVirtualKeyCode:n,...(n===13&&type==='keyDown'?{text:'\r'}:{})})
}
async function openTrace() {
  await visible('#methane-trace > summary')
  if (!await evaluate("document.querySelector('#methane-trace').open")) await key('#methane-trace > summary','Enter',13)
  await ready("document.querySelector('#methane-trace').open")
  await visible('#methane-total')
  await visible('#methane-download')
}
async function download(dir,name,action) {
  const path = join(out,dir)
  await mkdir(path)
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:path})
  await action()
  const data = await until(async () => {
    const bytes = await readFile(join(path,name))
    if (name.endsWith('.json')) return bytes.toString('utf8').trimEnd().endsWith('}') ? bytes : null
    return bytes.length>22 && bytes.readUInt32LE(bytes.length-22)===0x06054b50 ? bytes : null
  },name)
  files[dir+'/'+name] = sha(data)
  return data
}

// Independent direct ten-age sum on the synthetic teaching inputs. No solver imports.
function near(x,y) {
  assert.ok(Number.isFinite(x) && Math.abs(x-y)<=Math.max(1e-8,1e-12*Math.abs(y)),`${x} != ${y}`)
}
function verify(trace,year,population,k,potential) {
  assert.equal(trace.schema,'oe-methane/1')
  assert.equal(trace.reference,'OPEN_REFERENCE_DISCREPANCY')
  assert.equal(trace.method,'FOD-R10/1')
  assert.equal(trace.model,'connected-landfill-gas-v1')
  assert.match(trace.fingerprint,/^sha256:[a-f0-9]{64}$/)
  assert.equal(trace.units.mass,'Mg wet')
  assert.equal(trace.units.annual,'m³ CH4/a')
  assert.equal(trace.units.cumulative,'m³ CH4')
  assert.equal(trace.year,year)
  assert.equal(trace.k,k)
  assert.equal(trace.potential,potential)
  if (potential==='manual') {
    near(trace.l0,90)
    near(trace.fraction,.52)
  } else {
    // Converted dry kg in the one-Mg synthetic mixture, with 250 kg inert.
    const fibre=350*.85*.55, organics=400*.35*.70
    const carbon=(.44*fibre+.46*organics)/12.01, hydrogen=.06*(fibre+organics)/1.008
    const oxygen=(.45*fibre+.40*organics)/16, nitrogen=(.002*fibre+.025*organics)/14.01
    const methane=(4*carbon+hydrogen-2*oxygen-3*nitrogen)/8
    near(trace.l0,methane*22.414)
    near(trace.fraction,methane/carbon)
  }
  assert.equal(trace.intake.length,20)
  assert.equal(trace.cohorts.length,Math.min(20,year-2031))
  let annual=0,cumulative=0
  for (let i=0;i<20;i++) {
    const a=2031+i, mass=population*1.01**(a-2030)*.95*365/1000*.65*(1-.55*(1-.12))
    assert.equal(trace.intake[i][0],a)
    near(trace.intake[i][1],mass)
    for (let y=a+1;y<=year;y++) {
      let term=0
      for (let j=1;j<=10;j++) term+=mass*trace.l0*k/10*Math.exp(-k*(y-a-1+j/10))
      cumulative+=term
      if (y===year) {
        annual+=term
        assert.equal(trace.cohorts[i].year,a)
        near(trace.cohorts[i].mass,mass)
        near(trace.cohorts[i].methane,term)
      }
    }
  }
  near(trace.annual,annual)
  near(trace.sum,annual)
  near(trace.cumulative,cumulative)
  near(trace.residual,0)
  assert.equal(trace.residual,trace.annual-trace.sum)
}
async function trace(dir,year,{population=250000,k=.04,potential='manual',source='manual',assumptions='SYNTHETIC'}={}) {
  await openTrace()
  const bytes = await download(dir,`methane-${year}.json`,() => key('#methane-download','Enter',13))
  const result = JSON.parse(bytes)
  assert.equal(result.source,source)
  assert.equal(result.assumptions,assumptions)
  if (source==='manual') assert.equal(result.project,null)
  verify(result,year,population,k,potential)
  const rendered = await evaluate(`[...document.querySelectorAll('#methane-trace tbody tr')].map(row=>
    [...row.cells].map(c=>c.textContent.trim()))`)
  const format = new Intl.NumberFormat('en-US',{maximumSignificantDigits:8}).format
  assert.equal(rendered.length,result.cohorts.length)
  for (const [i,row] of rendered.entries()) {
    const c=result.cohorts[i]
    assert.equal(row[0],String(c.year))
    assert.deepEqual(row.slice(1,3).sort(),[format(c.mass),format(c.methane)].sort())
    if (!result.annual) assert.equal(row[3],'—')
  }
  return result
}

const widthOf = width => send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false})
async function checkLayouts(baseline) {
  const summaries = new Set()
  for (const theme of ['dark','light']) {
    await change('oe-theme-select',theme)
    await ready(`document.documentElement.dataset.oeTheme===${lit(theme)}`)
    for (const language of ['en','de','tr']) {
      await change('oe-language-select',language)
      await ready(`document.documentElement.lang===${lit(language)}`)
      for (const width of [320,768,1280]) {
        await widthOf(width)
        const observation = await evaluate(`(async () => {
          const trace=document.querySelector('#methane-trace'), table=trace.querySelector('table')
          await document.fonts.ready
          trace.scrollIntoView({block:'start',behavior:'instant'})
          scrollBy({top:-70,behavior:'instant'})
          await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)))
          const summary=trace.querySelector('summary'), download=trace.querySelector('#methane-download')
          return {
            summary:summary.innerText.trim(), total:trace.querySelector('#methane-total').innerText.trim(),
            viewport:document.documentElement.clientWidth, scroll:document.documentElement.scrollWidth,
            caption:table.caption?.innerText.trim(), headers:table.querySelectorAll('th[scope=col]').length,
            rows:table.querySelectorAll('tbody tr').length,
            targets:[summary,download].map(e=>{const {width,height,left,right}=e.getBoundingClientRect();return {width,height,left,right}})
          }
        })()`)
        const {summary,total,viewport,scroll,caption,headers,rows,targets} = observation
        summaries.add(summary)
        const expected = new Intl.NumberFormat(language,{maximumSignificantDigits:8}).format(baseline.annual)
        assert.ok(total.startsWith(expected+' m³ CH₄/'),total)
        assert.ok(summary && total && caption && headers===4 && rows===20,lit(observation))
        assert.ok(scroll<=viewport+2 && targets.every(t=>t.left>=-1&&t.right<=viewport+1&&t.height>=44&&t.width>=44),lit(observation))
        layouts.push({theme,language,width,...observation})
        if ((theme==='light' && ((language==='en'&&width===1280)||(language==='de'&&width===768))) ||
            (theme==='dark' && language==='tr' && width===320)) {
          const name=`${language}-${width}.png`
          const bytes=Buffer.from((await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64')
          assert.ok(bytes.length>1000 && bytes.readUInt32BE(0)===0x89504e47)
          await writeFile(join(out,name),bytes,{flag:'wx'})
          files[name]=sha(bytes)
        }
      }
    }
  }
  assert.equal(summaries.size,3)
  await change('oe-language-select','en')
  await send('Emulation.setEmulatedMedia',{media:'print'})
  await visible('#methane-trace table')
  assert.equal(await evaluate(`document.querySelectorAll('#methane-trace tbody tr').length`),20)
  assert.equal(await evaluate("getComputedStyle(document.getElementById('methane-download')).display"),'none')
  await send('Emulation.setEmulatedMedia',{media:'screen'})
}

async function connected() {
  await click('#city-scenario > .lab-actions button:nth-child(2)')
  await ready(`document.querySelector('#gas-waste-source').disabled`)
  const linked = {source:'landfill-builder'}
  const before = await trace('linked',2051,linked)
  assert.equal(before.project.id,'synthetic-start-medium')
  assert.equal(before.project.revision,1)
  assert.equal(before.project.session,1)
  await change('city-basePopulation','125000')
  await ready(`!!document.querySelector('[data-oe-city-draft-status=draft]')`)
  assert.deepEqual(await trace('draft',2051,linked),before)
  await click('#city-scenario > form button[type=submit]')
  await ready(`!!document.querySelector('[data-oe-city-draft-status=applied]')`)
  const applied = {...linked,population:125000}
  const after = await trace('applied',2051,applied)
  assert.equal(after.project.id,before.project.id)
  assert.equal(after.project.session,2)
  assert.equal(after.project.revision,2)
  near(after.annual,before.annual/2)
  pass('city-draft-apply-revision')

  await click('[data-oe-engineering-open]')
  await click('[data-oe-engineering-capture]')
  await visible('[data-oe-engineering-review=READY]')
  const name = 'openenviro-engineering.openenviro'
  const bytes = await download('archive',name,() => click('[data-oe-engineering-export]'))
  const saved = await verifyEngineeringArchiveBytes(bytes)
  assert.equal(saved.document.project.id,after.project.id)
  await send('DOM.enable')
  const {root} = await send('DOM.getDocument')
  const {nodeId} = await send('DOM.querySelector',{nodeId:root.nodeId,selector:'[data-oe-engineering-import-file]'})
  assert.ok(nodeId)
  await send('DOM.setFileInputFiles',{nodeId,files:[join(out,'archive',name)]})
  await visible('[data-oe-engineering-review=READY][data-imported=true]')
  await click('[data-oe-engineering-apply]')
  await visible('[data-oe-engineering-revision="3"]')
  await click('[data-oe-engineering-close]')
  const reopened = await trace('reopened',2051,{...applied,assumptions:'EDITED_ASSUMPTIONS'})
  assert.notEqual(reopened.project.id,after.project.id)
  assert.equal(reopened.project.revision,3)
  assert.equal(reopened.project.session,3)
  assert.deepEqual(reopened.cohorts,after.cohorts)
  assert.equal(reopened.cumulative,after.cumulative)
  pass('v2-download-reopen-new-copy')
}

async function offline(baseline) {
  await until(() => evaluate(`!!navigator.serviceWorker.controller && document.querySelector('#oe-offline-status')?.dataset.state==='ready'`),'offline shell',60000)
  await evaluate('window.__beforeReload=true')
  const network = {offline:true,latency:0,downloadThroughput:0,uploadThroughput:0}
  try { await send('Network.emulateNetworkConditions',network) }
  catch {
    await send('Network.emulateNetworkConditionsByRule',{offline:true,matchedNetworkConditions:[{urlPattern:'',latency:0,downloadThroughput:0,uploadThroughput:0}]})
    await send('Network.overrideNetworkState',network)
  }
  await send('Page.reload')
  await ready(`!window.__beforeReload && !navigator.onLine && !!navigator.serviceWorker.controller && !!document.querySelector('#oe-engineering-labs')`)
  await click('[data-oe-view=all]')
  await click('#city-scenario > .lab-actions button:first-child')
  await change('gas-simulation-year','2051')
  assert.equal(await evaluate("!!document.getElementById('methane-download')"),false,'deferred on offline reload')
  assert.deepEqual(await trace('offline',2051),baseline)
  assert.equal(files['offline/methane-2051.json'],files['baseline/methane-2051.json'])
  pass('offline-reload-identical-download')
}

await mkdir(out)
try {
  await new Promise((ok,fail) => { server.once('error',fail); server.listen(0,'127.0.0.1',ok) })
  const origin = `http://127.0.0.1:${server.address().port}`
  browser = await launchStudioBrowser(executable,out,m => {
    if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text)
    if(m.method==='Network.requestWillBeSent') {
      const u=new URL(m.params.request.url)
      if (/^https?:$/.test(u.protocol) && u.origin!==origin) errors.push('Unexpected external request')
    }
  })
  for (const domain of ['Page','Network','Runtime']) await send(domain+'.enable')
  await widthOf(1280)
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  const nav = await send('Page.navigate',{url:origin+'/openenviro/'})
  assert.ok(!nav.errorText,nav.errorText)
  await click('[data-oe-view=all]')
  await click('#city-scenario > .lab-actions button:first-child')
  await visible('#gas-simulation-year')
  assert.equal(await evaluate("!!document.getElementById('methane-download')"),false,'deferred before first opening')
  await key('#gas-simulation-year','Home',36)
  await ready(`document.querySelector('#gas-simulation-year').value==='2031'`)
  const initial = await trace('first',2031)
  assert.equal(initial.annual,0)
  await key('#gas-simulation-year','ArrowRight',39)
  await ready(`document.querySelector('#gas-simulation-year').value==='2032'`)
  await trace('second',2032)
  await change('gas-simulation-year','2051')
  const baseline = await trace('baseline',2051)
  pass('keyboard-first-year-next-year-closure')
  await checkLayouts(baseline)
  pass('localized-layouts-and-print')
  await change('gas-k','')
  await ready(`!document.querySelector('#methane-trace') && !document.querySelector('#methane-download') && !!document.querySelector('#gas-lab [role=alert]')`)
  await change('gas-k','0')
  await trace('zero',2051,{k:0,assumptions:'EDITED_ASSUMPTIONS'})
  await change('gas-k','0.04')
  await change('gas-potential-source','buswell')
  await trace('buswell',2051,{potential:'buswell',assumptions:'EDITED_ASSUMPTIONS'})
  await change('gas-potential-source','manual')
  assert.deepEqual(await trace('restored',2051),baseline)
  pass('invalid-zero-buswell-restore')
  await connected()
  await offline(baseline)
  assert.deepEqual(errors,[])
  const report = {schemaVersion:1,status:'PASS',scope:'SCRIPTED_METHANE_TRACE',shell:shell.version,
    browser:(await send('Browser.getVersion')).product,checks,layouts,files,errors,
    humanParticipants:0,externalAcceptance:'NOT_ASSERTED'}
  await writeFile(join(out,'report.json'),lit(report)+'\n',{flag:'wx'})
} finally {
  server.close()
  await browser?.close()
}
