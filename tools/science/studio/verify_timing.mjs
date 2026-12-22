/** Real Studio flow for a fixed duration and variable start. */
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export async function verifyTiming({
  diagnose,compare,requests,solves,cake,freight,ranges,review,local,absent,press,edit,
  page,wait,ready,value,focus,key,frames,width,shot,layout,pass,locale,download,city,restore,transfers,
  before,files,out,hash,recovery,selections,data,near,expand,selectShare,pauseNext,paused,resume
}){
  const offer={annual:'6500.00',date:'2031-02-28',source:'Örnek sözleşme'}
  const term={start:'2033',end:'2038',annual:'6000.00',upfront:'42000.00',date:'2031-03-01',source:'Örnek dönem teklifi'}
  const whole={...term,start:'2031',end:'2040'}
  const save=name=>download('#oy-export','OpenEnviro_Reservation_Timing.json',name)
  const blank=()=>absent('#ot-result,#ot-export,#oy-panel,#oy-result')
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
    await absent('#oy-result,#oy-export')
    assert.ok(await ready('#oy-run'))
  }
  async function scan(){
    const count=requests.length
    const expected={...requests.at(-1),op:'outlet-timing'}
    await press('#oy-run')
    await wait(()=>page(()=>{
      const run=document.getElementById('oy-run')
      if(!run||run.disabled)return false
      if(!document.getElementById('oy-export'))throw Error(document.getElementById('oy-status').innerText)
      return true
    }),'timing comparison',30000)
    assert.equal(requests.length,count+1)
    assert.deepEqual(requests.at(-1),expected)
  }
  await setup('tr')
  await fill('tr')
  await solve()
  await scan()
  pass('explicit-scan-same-terms')
  const first=await save('period.json')
  const result=JSON.parse(first.bytes)
  assert.equal(result.schema,'oe-outlet-timing/1')
  assert.equal(result.projectWritten,false)
  assert.equal(result.externalAcceptance,'NOT_ASSERTED')
  assert.deepEqual({op:'outlet-timing',...result.inputs,term:result.term},requests.at(-1))
  const starts=[2031,2032,2033,2034,2035]
  assert.deepEqual(result.windows.map(x=>x.start),starts)
  for(const mode of ['base','stress']){
    assert.deepEqual(result.markets[mode].starts,{annual:[2035],upfront:starts})
    assert.deepEqual(result.markets[mode].winners,['annual'])
    assert.equal((await data('#oy-'+mode+'-annual')).starts,'2035')
    assert.equal((await data('#oy-'+mode+'-upfront')).starts,starts.join(' '))
    assert.equal(result.markets[mode].reference,mode==='base'?'full':'current')
  }
  const summary=await page(()=>document.getElementById('oy-base-annual').innerText)
  assert.ok(summary.includes('Ek maliyet')&&summary.includes('26.024,49'))
  pass('discounted-start-and-five-prepayment-ties')
  await expand('#oy-ledger')
  const rows=await page(()=>[...document.querySelectorAll('#oy-ledger [data-start]')].map(x=>({
    year:+x.dataset.start,selected:x.hasAttribute('aria-current'),shares:[...x.querySelectorAll('[data-share]')].map(p=>
      [Number(p.dataset.share),p.dataset.eligible,p.innerText])})))
  assert.deepEqual(rows.map(r=>r.year),starts)
  assert.deepEqual(rows.filter(r=>r.selected).map(r=>r.year),[2033])
  for(const [i,w] of result.windows.entries()){
    assert.equal(w.end,2036+i)
    near(w.annualPV,6000*(1-1.05**-6)/.05/1.05**i)
    for(const mode of ['base','stress']){
      const choice=w.markets[mode]
      assert.equal(choice.share,0)
      near(choice.annual.total,4516369.887562654+w.annualPV)
      near(choice.upfront.total,4516369.887562654+42000)
      assert.ok(choice.annual.saving<0)
    }
    near(w.plans[0].unused,131.272962)
    assert.equal(w.plans[0].idleYears,6)
    assert.equal(w.plans[1].firstGap,i?2031:2037)
    assert.deepEqual(rows[i].shares.map(a=>a.slice(0,2)),w.plans.map(p=>[p.share,String(p.feasible)]))
    assert.ok(rows[i].shares[1][2].includes(String(w.plans[1].firstGap)))
    assert.ok(rows[i].shares[0][2].includes('131,272962'))
  }
  pass('paid-idle-tonnes-and-gap-years')
  await press('#ot-all')
  await solve(whole)
  await scan()
  const full=JSON.parse((await save('whole.json')).bytes)
  assert.equal(full.windows.length,1)
  assert.equal(full.windows[0].markets.base.share,25)
  assert.equal(full.windows[0].markets.stress.share,0)
  near(full.windows[0].markets.base.upfront.total,4507208.82436833,1e-7)
  assert.equal((await data('#oy-base')).winners,'upfront')
  pass('single-full-window-market-reversal')
  await edit('#ot-annual','0')
  await blank()
  await edit('#ot-upfront','0')
  await solve({...whole,annual:'0',upfront:'0'})
  await scan()
  assert.equal((await data('#oy-base')).winners,'annual upfront')
  pass('edits-clear-and-exact-payment-tie')
  const titles=new Set()
  for(const lang of ['en','de','tr']){
    await locale(lang)
    await absent('#oy-panel')
    await setup(lang)
    await fill(lang)
    await solve()
    await scan()
    titles.add(await page(()=>document.getElementById('oy-run').innerText))
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#oy-run')
      await key('Tab',9)
      await frames()
      const info=await page(()=>{
        const root=document.documentElement,panel=document.getElementById('oy-panel')
        const buttons=[...panel.querySelectorAll('button')]
        const ledger=document.getElementById('oy-ledger')
        const keyboard=document.activeElement===ledger.querySelector('summary')&&document.activeElement.matches(':focus-visible')
        ledger.open=true
        const overflow=Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth,
          ledger.scrollWidth-ledger.clientWidth)
        ledger.open=false
        return {width:innerWidth,language:panel.closest('[lang]').lang,keyboard,overflow,
          labelled:buttons.length===2&&buttons.every(b=>!!b.innerText.trim())&&
            document.getElementById('oy-run').getAttribute('aria-describedby')==='oy-hint',
          height:Math.min(...buttons.map(b=>b.getBoundingClientRect().height))}
      })
      assert.ok(info.width===w&&info.language===lang&&info.labelled&&info.keyboard&&
        info.overflow<=1&&info.height>=44,JSON.stringify(info))
      layout.push(info)
      if(w==={en:1280,de:768,tr:320}[lang])await shot(lang)
    }
  }
  assert.equal(titles.size,3)
  pass('nine-keyboard-layouts')
  async function reopen(file,label){
    const count=requests.length
    await press('#ot-clear')
    await restore(file,label)
    await wait(async()=>await value('ot-source')===term.source,'restored term',15000)
    for(const [k,v] of Object.entries(term))assert.equal(await value('ot-'+k),local(v,'tr'))
    await blank()
    assert.equal(requests.length,count)
  }
  await reopen(first,'original')
  const altered=structuredClone(result)
  altered.markets.base.winners=['upfront']
  altered.markets.base.starts.annual=[2031]
  altered.windows[0].plans[1].feasible=true
  const bytes=Buffer.from(JSON.stringify(altered)),path=join(out,'changed-results.json')
  await writeFile(path,bytes,{flag:'wx'})
  files['changed-results.json']=hash(bytes)
  await reopen({path,bytes},'changed-results')
  await solve()
  await scan()
  assert.ok(first.bytes.equals((await save('replay.json')).bytes))
  pass('inputs-only-recalculation')
  await edit('#or-annual','6550')
  await absent('#ot-panel')
  await open()
  const count=requests.length
  await restore(first,'other-offer')
  await wait(()=>page(()=>document.getElementById('ot-error')?.innerText.trim()),'different annual offer refused',15000)
  assert.equal(requests.length,count)
  assert.equal(await value('ot-upfront'),'')
  await blank()
  pass('different-full-offer-refused')
  await edit('#or-annual','6500,00')
  await open()
  await fill('tr')
  for(const action of ['edit','dispose']){
    await solve(action==='edit'?term:{...term,upfront:'9'})
    pauseNext()
    await press('#oy-run')
    await paused()
    if(action==='edit')await edit('#ot-upfront','9')
    else await selectShare(0)
    await resume()
    await blank()
    if(action==='edit')assert.equal(await value('ot-upfront'),'9')
    else await absent('#ot-panel')
  }
  pass('late-reply-discarded')
  assert.ok(before.bytes.equals((await city('after.oecity')).bytes))
  assert.deepEqual(selections.map(r=>r.sha256),[hash(first.bytes),hash(bytes),hash(first.bytes)])
  assert.equal(await page(source=>[localStorage,sessionStorage].some(store=>Object.values(store).some(v=>v.includes(source))),term.source),false)
  const receipts=await transfers.finish()
  assert.deepEqual(receipts.map(r=>r.file),['before.oecity','period.json','whole.json','replay.json','after.oecity'])
  assert.equal(new Set(receipts.map(r=>r.guid)).size,5)
  pass('unchanged-project-bytes')
}
