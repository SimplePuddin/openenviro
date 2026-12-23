/** Real Studio flow for a private, printable fixed choice. */
import {ledgerChecks} from './verify_ledger.mjs'
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

export async function verifyBrief({send,choose,
  diagnose,compare,requests,solves,cake,freight,ranges,review,local,absent,press,edit,
  page,wait,ready,value,focus,key,frames,width,shot,layout,pass,locale,download,city,restore,transfers,
  before,files,out,hash,recovery,selections,data,near,expand,selectShare,pauseNext,paused,resume,ledger
}){
  const checks=ledgerChecks({page,press,edit,wait,ready,requests,restore,frames,files,out,
    hash,pauseNext,paused,resume,focus,key,width,shot,pass,ledger})
  const offer={annual:'6500.00',date:'2031-02-28',source:'Örnek sözleşme'}
  const term={start:'2033',end:'2038',annual:'6000.00',upfront:'42000.00',date:'2031-03-01',source:'Örnek dönem teklifi'}
  const whole={...term,start:'2031',end:'2040'}
  const blank=()=>absent('#ot-result,#ot-export,#og-panel,#og-result')
  const date=(id,v)=>page(([id,v])=>{
    const node=document.getElementById(id+'-date')
    node.value=v
    node.dispatchEvent(new Event('input',{bubbles:true}))
  },[id,v])
  async function open(){
    await press('#or-run')
    await wait(()=>ready('#ot-panel>summary'),'term comparison available')
    await expand('#ot-panel')
    await wait(()=>ready('#ot-start'),'start year')
    for(const k of Object.keys(term))assert.equal(await value('ot-'+k),'')
    await blank()
  }
  async function setup(lang){
    await diagnose(lang)
    await compare(lang)
    await absent('#ot-panel')
    await edit('#or-annual',local(offer.annual,lang))
    await date('or',offer.date)
    await edit('#or-source',offer.source)
    await open()
  }
  async function fill(lang){
    for(const [k,v] of Object.entries(term)){
      if(k==='date')await date('ot',v)
      else await edit('#ot-'+k,local(v,lang))
    }
  }
  async function solve(v=term){
    await blank()
    const count=requests.length
    await press('#ot-run')
    await wait(()=>page(()=>{
      const error=document.getElementById('ot-error')?.innerText.trim()
      if(error)throw Error(error)
      return document.getElementById('ot-export')?.getClientRects().length
    }),'term comparison')
    assert.equal(requests.length,count+1)
    assert.deepEqual(requests.at(-1),{...solves[0],op:'outlet-term',focus:25,recovery,outlet:cake,
      freight,ranges,review,offer,term:v})
    assert.equal((await data('#ot-stress')).winners,v.annual==='0'&&v.upfront==='0'?'current annual upfront':'current')
    await absent('#og-result,#og-export')
    assert.ok(await ready('#og-run'))
  }
  async function scan(){
    const count=requests.length
    const expected={...requests.at(-1),op:'outlet-regret'}
    await press('#og-run')
    await wait(()=>page(()=>{
      const run=document.getElementById('og-run')
      if(!run||run.disabled)return false
      if(!document.getElementById('og-export'))throw Error(document.getElementById('og-status').innerText)
      return true
    }),'fixed plan comparison',30000)
    assert.equal(requests.length,count+1)
    assert.deepEqual(requests.at(-1),expected)
  }
  const titles=new Set(),reports=[]
  const current={contract:'current',share:0,tariff:'delivered',start:null}
  const full={contract:'full',share:25,tariff:'split',start:null}
  const deferred={contract:'upfront',share:0,tariff:'split',start:2033}
  const annual={contract:'annual',share:0,tariff:'delivered',start:2035}
  async function toggleConsent(){
    await focus('#ob-consent')
    const before=await page(()=>document.getElementById('ob-consent').checked)
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',
      {type,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32})
    assert.equal(await page(()=>document.getElementById('ob-consent').checked),!before)
  }
  async function pick(p){
    const index=await page(p=>{
      const all=[...document.querySelectorAll('#og-ledger [data-option]')]
      return all.findIndex(node=>node.dataset.option===[p.contract,p.share,p.tariff].join('-'))
    },p)
    assert.ok(index>=0)
    await choose('#ob-plan',String(index))
    assert.ok(!await ready('#ob-run'))
    if(p.start){
      assert.ok(!await ready('#ob-consent'))
      await choose('#ob-start',String(p.start))
    }else assert.ok(!await ready('#ob-start'))
    await absent('#ob-html,#ob-json')
    assert.ok(!await ready('#ob-run'))
    await toggleConsent()
    await wait(()=>ready('#ob-run'),'review consent',3500)
  }
  async function issue(p,lang,tag){
    await pick(p)
    const n=requests.length
    const base=requests.findLast(x=>x.op==='outlet-regret')
    await press('#ob-run')
    await wait(()=>page(()=>{
      if(document.querySelector('#ob-html'))return true
      if(!document.querySelector('#ob-run').disabled)throw Error(document.querySelector('#ob-status').innerText)
    }),'fresh brief',45000)
    assert.equal(requests.length,n+1)
    assert.deepEqual(requests.at(-1),{...base,op:'outlet-brief',choice:p,lang,consent:true})
    const json=await download('#ob-json','OpenEnviro_Plan_Brief.json',tag+'.json')
    const html=await download('#ob-html','OpenEnviro_Plan_Brief.html',tag+'.html')
    const d=JSON.parse(json.bytes)
    assert.equal(d.schema,'oe-outlet-brief/1')
    assert.deepEqual(d.choice,p)
    assert.equal(d.lang,lang)
    assert.equal(d.projectWritten,false)
    assert.equal(d.externalAcceptance,'NOT_ASSERTED')
    assert.equal(d.inputs.recovery,recovery)
    assert.equal(d.years.length,10)
    assert.ok(html.bytes.includes('<code id="stamp">'+hash(json.bytes)+'</code>'))
    assert.deepEqual(d.winners.map(x=>[x.contract,x.share,x.tariff]),[['current',0,'delivered'],['current',0,'split']])
    for(const k of ['base','stress']){
      near(d.selected.cost[k],d.capital+d.upfront+d.years.reduce((a,y)=>a+y.pv[k],0),1e-7)
      near(d.selected.regret[k],d.selected.cost[k]-d.minima[k],1e-7)
    }
    reports.push({tag,html,json,d})
    return reports.at(-1)
  }
  await setup('tr')
  await fill('tr')
  await solve()
  await scan()
  assert.equal(await value('ob-plan'),'')
  assert.ok(!await ready('#ob-consent')&&!await ready('#ob-run'))
  await absent('#ob-html,#ob-json')
  pass('explicit-plan-and-private-consent')
  const first=await issue(full,'tr','full')
  assert.equal(first.d.selected.winner,false)
  near(first.d.selected.worst,179622.89721334475)
  assert.ok(first.d.years.every(y=>y.covered&&y.annual===6500&&y.secondary>71))
  pass('nonwinner-full-annual-ledger')
  await toggleConsent()
  await absent('#ob-html,#ob-json')
  await checks.negative(first)
  const shift=await issue(deferred,'tr','deferred')
  assert.deepEqual(shift.d.selected.starts,[2031,2032,2033,2034,2035])
  assert.equal(shift.d.upfront,42000)
  assert.ok(shift.d.years.every(y=>y.annual===0&&y.covered===(y.year>=2033&&y.year<=2038)))
  pass('five-tied-starts-and-single-prepayment')
  await pick(annual)
  pauseNext()
  await press('#ob-run')
  await paused()
  await choose('#ob-plan','0')
  await resume()
  await absent('#ob-html,#ob-json')
  assert.ok(!await ready('#ob-run'))
  pass('stale-choice-discarded')
  async function reopen(file,label){
    const count=requests.length
    await press('#ot-clear')
    await restore(file,label)
    await wait(async()=>await value('ot-source')===term.source,'restored term',15000)
    for(const [k,v] of Object.entries(term))assert.equal(await value('ot-'+k),local(v,'tr'))
    await blank()
    assert.equal(requests.length,count)
  }
  await reopen(first.json,'original')
  const forged=structuredClone(first.d)
  forged.selected.winner=true
  forged.years[0].annual=0
  forged.choice.share=100
  const bytes=Buffer.from(JSON.stringify(forged)),path=join(out,'changed-results.json')
  await writeFile(path,bytes,{flag:'wx'})
  files['changed-results.json']=hash(bytes)
  await reopen({path,bytes},'changed-results')
  await solve()
  await scan()
  assert.equal(await value('ob-plan'),'')
  const replay=await issue(full,'tr','replay')
  assert.ok(first.json.bytes.equals(replay.json.bytes)&&first.html.bytes.equals(replay.html.bytes))
  pass('settings-only-replay-identical-files')
  await edit('#or-annual','6550')
  await absent('#ob-panel,#ot-panel')
  await open()
  const count=requests.length
  await restore(first.json,'other-offer')
  await wait(()=>page(()=>document.getElementById('ot-error')?.innerText.trim()),'different offer refused',15000)
  assert.equal(requests.length,count)
  assert.equal(await value('ot-upfront'),'')
  await blank()
  pass('different-full-offer-refused')
  for(const lang of ['en','de','tr']){
    await locale(lang)
    await absent('#ob-panel')
    await setup(lang)
    await fill(lang)
    await solve()
    await scan()
    const selected=lang==='en'?current:lang==='de'?annual:full
    const file=await issue(selected,lang,lang)
    if(lang==='en')assert.ok(file.d.selected.winner&&file.d.years.every(y=>!y.covered&&y.annual===0))
    if(lang==='de')assert.ok(file.d.years.every(y=>y.annual===(y.year>=2035?6000:0)))
    await checks.localized(file)
    await checks.pair(first,lang==='tr'?shift:file,lang)
    titles.add(await page(()=>document.querySelector('#ob-title').innerText))
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#ob-run')
      await key('Tab',9)
      await frames()
      const info=await page(()=>{
        const root=document.documentElement,panel=document.getElementById('ob-panel')
        const buttons=[...panel.querySelectorAll('button')]
        return {width:innerWidth,language:panel.closest('[lang]').lang,
          keyboard:document.activeElement===document.querySelector('#ob-html')&&document.activeElement.matches(':focus-visible'),
          labelled:[...panel.querySelectorAll('select,input')].every(e=>e.labels[0]?.innerText.trim())&&
            buttons.length===3&&buttons.every(b=>!!b.innerText.trim()),
          height:Math.min(...buttons.map(b=>b.getBoundingClientRect().height)),
          overflow:Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth)}
      })
      assert.ok(info.width===w&&info.language===lang&&info.labelled&&info.keyboard&&info.overflow<=1&&info.height>=44,JSON.stringify(info))
      layout.push(info)
      if(w==={en:1280,de:768,tr:320}[lang])await shot(lang)
    }
  }
  assert.equal(titles.size,3)
  pass('two-live-replays-and-nine-column-deltas')
  pass('same-plan-refused-and-stale-pair-cleared')
  pass('three-languages-read-only-ledger-and-nine-layouts')
  pass('current-and-paid-idle-years')
  pass('nine-keyboard-layouts')
  await pick(annual)
  pauseNext()
  await press('#ob-run')
  await paused()
  await edit('#ot-upfront','9')
  await resume()
  await blank()
  await absent('#ob-panel,#ob-html,#ob-json')
  pass('late-edited-term-discarded')
  assert.ok(before.bytes.equals((await city('after.oecity')).bytes))
  assert.deepEqual(selections.map(r=>r.sha256),[hash(first.json.bytes),hash(bytes),hash(first.json.bytes)])
  assert.equal(await page(source=>[localStorage,sessionStorage].some(s=>Object.values(s).some(v=>v.includes(source))),term.source),false)
  const receipts=await transfers.finish()
  assert.deepEqual(receipts.map(r=>r.file),['before.oecity',...reports.flatMap(v=>[v.tag+'.json',v.tag+'.html']),'after.oecity'])
  assert.equal(new Set(receipts.map(r=>r.guid)).size,14)
  pass('unchanged-project-bytes')
  await send('Fetch.disable')
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
  for(const {html,json,d,tag} of reports){
    const url=pathToFileURL(html.path).href
    const nav=await send('Page.navigate',{url})
    assert.ok(!nav.errorText,nav.errorText)
    await wait(()=>page(url=>location.href===url&&document.readyState==='complete',url).catch(()=>false),'offline HTML')
    const check=await page(()=>({
      lang:document.documentElement.lang,stamp:document.getElementById('stamp')?.textContent,
      reserved:document.getElementById('coverage')?.innerText.split(' · ').at(-1),
      winners:document.querySelectorAll('#winners li').length,
      counts:[...document.querySelectorAll('table')].map(t=>t.tBodies[0].rows.length),
      active:document.querySelectorAll('script,iframe,img,link,form,[src],[href],[onclick]').length,
      sources:document.body.innerText.includes('Örnek dönem teklifi')&&document.body.innerText.includes('2031-02-28')
    }))
    assert.deepEqual(check,{lang:d.lang,stamp:hash(json.bytes),reserved:String(d.years.filter(y=>y.covered).length),winners:2,counts:[2,10,10],active:0,sources:true})
    await width(320)
    assert.ok(await page(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1))
    if(['tr','en','de'].includes(tag)){
      const pdf=Buffer.from((await send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false})).data,'base64')
      assert.ok(pdf.subarray(0,5).toString()==='%PDF-'&&pdf.length>4000)
      const name=tag+'.pdf'
      await writeFile(join(out,name),pdf,{flag:'wx'})
      files[name]=hash(pdf)
    }
  }
  pass('offline-local-html-and-three-printed-pdfs')
}
