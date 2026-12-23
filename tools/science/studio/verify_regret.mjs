/** Real Studio flow for one fixed contract across both export prices. */
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export async function verifyRegret({
  diagnose,compare,requests,solves,cake,freight,ranges,review,local,absent,press,edit,
  page,wait,ready,value,focus,key,frames,width,shot,layout,pass,locale,download,city,restore,transfers,
  before,files,out,hash,recovery,selections,data,near,expand,selectShare,pauseNext,paused,resume
}){
  const offer={annual:'6500.00',date:'2031-02-28',source:'Örnek sözleşme'}
  const term={start:'2033',end:'2038',annual:'6000.00',upfront:'42000.00',date:'2031-03-01',source:'Örnek dönem teklifi'}
  const whole={...term,start:'2031',end:'2040'}
  const save=name=>download('#og-export','OpenEnviro_Reservation_Regret.json',name)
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
  await setup('tr')
  await fill('tr')
  await solve()
  await scan()
  pass('explicit-choice-on-same-study')
  const first=await save('period.json')
  const result=JSON.parse(first.bytes)
  assert.equal(result.schema,'oe-outlet-regret/1')
  assert.equal(result.criterion,'MINIMAX_REGRET_REAL_EUR')
  assert.equal(result.projectWritten,false)
  assert.equal(result.externalAcceptance,'NOT_ASSERTED')
  assert.deepEqual({op:'outlet-regret',...result.inputs,term:result.term},requests.at(-1))
  assert.equal(result.evaluated,26)
  assert.equal(result.rows.length,10)
  const winners=()=>page(()=>[...document.querySelectorAll('#og-winners [data-option]')].map(node=>node.dataset.option))
  const current=['current-0-delivered','current-0-split']
  assert.deepEqual(await winners(),current)
  near(result.minima.base,4515400.101408032)
  near(result.minima.stress,4516369.887562654)
  near(result.minimum,969.7861546226989,1e-7)
  near(result.withoutReservation,result.minimum)
  near(result.withReservation,26024.492704757413)
  assert.ok(await page(()=>document.getElementById('og-current').innerText.includes('969,79')&&
    document.getElementById('og-reserved').innerText.includes('26.024,49')))
  pass('separate-minima-and-no-purchase-ties')
  await expand('#og-ledger')
  const list=await page(()=>[...document.querySelectorAll('#og-ledger [data-option]')].map(node=>
    [node.dataset.option,node.dataset.winner]))
  assert.deepEqual(list,result.rows.map(p=>[[p.contract,p.share,p.tariff].join('-'),String(p.winner)]))
  for(const p of result.rows) {
    if(p.contract==='annual')assert.deepEqual(p.starts,[2035])
    if(p.contract==='upfront')assert.deepEqual(p.starts,[2031,2032,2033,2034,2035])
    if(p.contract!=='full')assert.equal(p.share,0)
    for(const mode of ['base','stress'])near(p.regret[mode],p.cost[mode]-result.minima[mode],1e-7)
    near(p.worst,Math.max(p.regret.base,p.regret.stress))
    assert.equal(p.winner,p.contract==='current')
  }
  const switchPlan=result.rows.find(p=>p.contract==='full'&&p.share===25&&p.tariff==='split')
  assert.deepEqual(switchPlan.binding,['stress'])
  near(switchPlan.regret.base,0)
  near(switchPlan.regret.stress,179622.89721334475)
  pass('fixed-share-tariff-and-tied-dates')
  await press('#ot-all')
  await solve(whole)
  await scan()
  const full=JSON.parse((await save('whole.json')).bytes)
  assert.equal(full.evaluated,14)
  assert.equal(full.rows.length,14)
  near(full.minimum,9161.06319432398,1e-7)
  near(full.minima.base,4507208.82436833,1e-7)
  assert.deepEqual(await winners(),current)
  const advance=full.rows.find(p=>p.contract==='upfront'&&p.share===25&&p.tariff==='split')
  near(advance.regret.base,0)
  assert.ok(advance.regret.stress>full.minimum&&!advance.winner)
  pass('full-horizon-no-price-switching')
  await edit('#ot-annual','0')
  await blank()
  await edit('#ot-upfront','0')
  await solve({...whole,annual:'0',upfront:'0'})
  await scan()
  assert.deepEqual(await winners(),[...current,'annual-0-delivered','annual-0-split','upfront-0-delivered','upfront-0-split'])
  pass('zero-fees-six-winners')
  const titles=new Set()
  for(const lang of ['en','de','tr']){
    await locale(lang)
    await absent('#og-panel')
    await setup(lang)
    await fill(lang)
    await solve()
    await scan()
    titles.add(await page(()=>document.getElementById('og-run').innerText))
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#og-run')
      await key('Tab',9)
      await frames()
      const info=await page(()=>{
        const root=document.documentElement,panel=document.getElementById('og-panel')
        const buttons=[...panel.querySelectorAll('button')]
        const ledger=document.getElementById('og-ledger')
        const keyboard=document.activeElement===ledger.querySelector('summary')&&document.activeElement.matches(':focus-visible')
        ledger.open=true
        const overflow=Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth,
          ledger.scrollWidth-ledger.clientWidth)
        ledger.open=false
        return {width:innerWidth,language:panel.closest('[lang]').lang,keyboard,overflow,
          labelled:buttons.length===5&&buttons.map(b=>b.id).join()==='og-run,og-export,ob-run,ov-run,ov-clear'&&buttons.every(b=>!!b.innerText.trim())&&
            document.getElementById('og-run').getAttribute('aria-describedby')==='og-hint',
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
  altered.minimum=0
  altered.rows[0].share=100
  altered.rows.at(-1).winner=true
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
    await press('#og-run')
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
