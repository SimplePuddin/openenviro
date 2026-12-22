/** Real Studio flow for a short annual or prepaid outlet contract. */
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export async function verifyTerm({
  diagnose,compare,requests,solves,cake,freight,ranges,review,local,absent,press,edit,
  page,wait,ready,value,focus,key,frames,width,shot,layout,pass,locale,download,city,restore,transfers,
  before,files,out,hash,recovery,selections,data,near,expand,selectShare,pauseNext,paused,resume
}){
  const offer={annual:'6500.00',date:'2031-02-28',source:'Örnek sözleşme'}
  const term={start:'2033',end:'2038',annual:'6000.00',upfront:'42000.00',date:'2031-03-01',source:'Örnek dönem teklifi'}
  const whole={...term,start:'2031',end:'2040'}
  const save=name=>download('#ot-export','OpenEnviro_Reservation_Term.json',name)
  const blank=()=>absent('#ot-result,#ot-export')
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
    assert.equal((await data('#ot-stress')).winners,'current')
    return (await data('#ot-base')).winners
  }
  async function invalid(id){
    const count=requests.length
    await press('#ot-run')
    await wait(()=>page(k=>document.getElementById('ot-'+k)?.getAttribute('aria-invalid')==='true'&&
      document.activeElement.id==='ot-'+k&&document.getElementById('ot-error').innerText.length,id),'invalid '+id)
    await blank()
    assert.equal(requests.length,count)
  }
  await setup('tr')
  await invalid('start')
  for(const v of ['2030','2041','2e03']){
    await edit('#ot-start',v)
    await invalid('start')
  }
  await edit('#ot-start',term.start)
  await edit('#ot-end','2032')
  await invalid('end')
  await edit('#ot-end',term.end)
  await invalid('annual')
  await edit('#ot-annual','0,001')
  await invalid('annual')
  await edit('#ot-annual','6000,00')
  for(const v of ['-1','0,001','1.000,00','1000000000000,01']){
    await edit('#ot-upfront',v)
    await invalid('upfront')
  }
  await edit('#ot-upfront','42000,00')
  await invalid('date')
  await date('ot',term.date)
  await invalid('source')
  await edit('#ot-source',term.source)
  pass('explicit-period-prices-date-and-source')
  assert.equal(await solve(),'full')
  const first=await save('period.json')
  const result=JSON.parse(first.bytes)
  assert.equal(result.schema,'oe-outlet-term/1')
  assert.equal(result.projectWritten,false)
  assert.equal(result.externalAcceptance,'NOT_ASSERTED')
  assert.deepEqual({op:'outlet-term',...result.inputs,term:result.term},requests.at(-1))
  assert.deepEqual(result.term,term)
  assert.equal(result.plans[1].firstGap,2031)
  assert.equal(result.plans[1].feasible,false)
  const sections=await page(()=>[...document.querySelectorAll('#ot-timeline rect')].map(n=>n.getAttribute('class')))
  assert.equal(sections.length,10)
  assert.equal(result.years.length,10)
  for(const [i,y] of result.years.entries()){
    const active=i>=2&&i<=7
    assert.equal(y.year,2031+i)
    assert.equal(y.covered,active)
    assert.equal(y.capacity,active?review.capacity:cake.capacity)
    assert.equal(sections[i],active?'on-covered':'on-gap')
    near(y.annualPV,(active?6000:0)/1.05**(i+1))
    near(y.fullPV,6500/1.05**(i+1))
    near(result.plans[1].gaps[i],active?0:21.87882618578124)
  }
  pass('both-tails-and-timeline')
  const pv=(1-1.05**-10)/.05
  const partial=(1.05**-2-1.05**-8)/.05
  near(result.fees.full,pv*6500)
  near(result.fees.annual,partial*6000)
  near(result.fees.upfront,42000)
  near(result.annualEquivalent,42000/partial)
  near(result.upfrontEquivalent,6000*partial)
  assert.equal(result.markets.base.options.annual.share,0)
  assert.equal(result.markets.base.options.full.share,25)
  assert.equal(result.markets.base.upfrontLimit,null)
  await expand('#ot-ledger')
  await expand('#ot-equivalence')
  await expand('#ot-shares')
  assert.deepEqual(await page(()=>[...document.querySelectorAll('#ot-ledger [data-year]')].map(x=>
    [x.dataset.year,x.dataset.covered])),result.years.map(y=>[String(y.year),String(y.covered)]))
  pass('discount-clock-and-paid-idle-years')
  await press('#ot-all')
  assert.equal(await solve(whole),'upfront')
  const full=JSON.parse((await save('whole.json')).bytes)
  const base=full.markets.base
  assert.equal(base.options.upfront.share,25)
  assert.equal(base.options.upfront.tariff,'split')
  near(base.options.upfront.saving,9161.06319432398,1e-7)
  assert.deepEqual([base.annualLimit,base.upfrontLimit],['6500.00','50191.27'])
  pass('full-window-and-price-reversal')
  await edit('#ot-upfront','50000')
  assert.equal(await solve({...whole,upfront:'50000'}),'annual')
  await edit('#ot-end','2039')
  assert.equal(await solve({...whole,upfront:'50000',end:'2039'}),'full')
  assert.ok(await page(()=>document.querySelector('#ot-focus').innerText.includes('2040')))
  pass('expiry-restores-original-limit')
  const titles=new Set()
  for(const lang of ['en','de','tr']){
    await locale(lang)
    await absent('#ot-panel')
    await setup(lang)
    await fill(lang)
    assert.equal(await solve(),'full')
    titles.add(await page(()=>document.querySelector('#ot-panel summary').innerText))
    const text=await page(()=>document.getElementById('ot-panel').innerText)
    assert.ok(text.includes(term.source)&&text.includes(term.date)&&text.includes('2033–2038'))
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#ot-source')
      await key('Tab',9)
      await frames()
      const info=await page(()=>{
        const root=document.documentElement,panel=document.getElementById('ot-panel')
        const fields=[...panel.querySelectorAll('input')],buttons=[...panel.querySelectorAll('button')]
        const [left,right]=[...panel.querySelectorAll('#ot-axis span')].map(x=>x.getBoundingClientRect())
        if(left.right>=right.left||document.getElementById('ot-timeline').getBoundingClientRect().height<10)
          throw Error('Coverage years or bars overlap')
        return {width:innerWidth,language:panel.closest('[lang]').lang,
          labelled:fields.length===7&&fields.every(x=>!!x.labels?.[0]?.innerText.trim()),
          keyboard:document.activeElement.id==='ot-run'&&document.activeElement.matches(':focus-visible'),
          overflow:Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth),
          height:Math.min(...fields.concat(buttons).map(x=>x.getBoundingClientRect().height))}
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
  altered.fees.upfront=0
  altered.years[0].capacity=review.capacity
  const bytes=Buffer.from(JSON.stringify(altered)),path=join(out,'changed-results.json')
  await writeFile(path,bytes,{flag:'wx'})
  files['changed-results.json']=hash(bytes)
  await reopen({path,bytes},'changed-results')
  await solve()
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
    pauseNext()
    await press('#ot-run')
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
