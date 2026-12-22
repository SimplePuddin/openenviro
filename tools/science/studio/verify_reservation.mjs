/** Real inputs, paused replies, private file replay and original city bytes.
 * Run verify_outlet_needs.mjs with --reservation for a dedicated session. */
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export async function verifyReservation({
  diagnose,compare,requests,solves,cake,freight,ranges,review,local,absent,press,edit,
  page,wait,ready,value,focus,key,frames,width,shot,layout,pass,locale,download,city,restore,transfers,
  before,files,out,hash,recovery,selections,data,near,expand,selectShare,pauseNext,paused,resume
}){
  const source='Örnek sözleşme',date='2031-02-28'
  const offer={annual:'6500.00',date,source}
  const save=name=>download('#or-export','OpenEnviro_Reservation.json',name)
  const blank=()=>absent('#or-result,#or-export')
  const setDate=()=>page(v=>{
    const input=document.getElementById('or-date')
    input.value=v
    input.dispatchEvent(new Event('input',{bubbles:true}))
  },date)
  async function setup(language){
    await diagnose(language)
    await absent('#or-panel')
    await compare(language)
    await wait(()=>ready('#or-annual'),'annual fee field')
    for(const field of ['annual','source','date'])assert.equal(await value('or-'+field),'')
    await blank()
  }
  async function fill(lang){
    await edit('#or-annual',local(offer.annual,lang))
    await setDate()
    await edit('#or-source',source)
  }
  async function calculate(annual=offer.annual){
    await blank()
    const count=requests.length
    await press('#or-run')
    await wait(()=>page(()=>{
      const error=document.getElementById('or-error')?.innerText.trim()
      if(error)throw Error(error)
      return document.getElementById('or-export')?.getClientRects().length
    }),'reservation result')
    const expected={...solves[0],op:'outlet-reservation',focus:25,recovery,outlet:cake,freight,ranges,review,
      offer:{...offer,annual}}
    assert.equal(requests.length,count+1)
    assert.deepEqual(requests.at(-1),expected)
    return data('#or-base-best')
  }
  async function invalid(id){
    const count=requests.length
    await press('#or-run')
    await wait(()=>page(k=>document.getElementById('or-'+k)?.getAttribute('aria-invalid')==='true'&&
      document.activeElement.id==='or-'+k&&document.getElementById('or-error').innerText.length,id),'invalid '+id)
    await blank()
    assert.equal(requests.length,count)
  }
  await setup('tr')
  await invalid('annual')
  for(const v of ['-1','0,001','6.500,00','1000000000,01']){
    await edit('#or-annual',v)
    await invalid('annual')
  }
  await edit('#or-annual','6500,00')
  await invalid('date')
  await setDate()
  await invalid('source')
  await edit('#or-source',source)
  pass('explicit-date-source-and-annual-fee')
  const base=await calculate()
  assert.deepEqual([base.decision,base.ceiling],['reserve','6625.59'])
  assert.equal((await data('#or-base-delivered')).decision,'keep')
  assert.equal((await data('#or-base-split')).decision,'reserve')
  assert.equal((await data('#or-stress-best')).decision,'keep')
  const first=await save('offer.json')
  const result=JSON.parse(first.bytes)
  assert.equal(result.schema,'oe-outlet-reservation/1')
  assert.deepEqual(result.offer,offer)
  assert.deepEqual({op:'outlet-reservation',...result.inputs,offer},requests.at(-1))
  assert.equal(result.projectWritten,false)
  assert.equal(result.externalAcceptance,'NOT_ASSERTED')
  const pv=(1-1.05**-10)/.05
  near(result.factor,pv)
  near(result.extra,21.878827)
  near(result.present,6500*pv,1e-7)
  near(Number(base.saving),4516369.887562654-4465208.824368331-6500*pv,1e-7)
  assert.equal(result.markets.base.best.proposed.share,25)
  assert.equal(result.markets.base.best.current.share,0)
  near(result.markets.base.best.breakEven,6625.591743761797)
  near(result.markets.stress.best.saving,-6500*pv,1e-7)
  pass('two-markets-and-tariff-reversal')
  const bars=await page(()=>['base','stress'].flatMap(market=>
    [...document.querySelectorAll('#or-'+market+'-best svg rect')].map(rect=>Number(rect.getAttribute('width')))))
  assert.equal(bars.length,4)
  near(bars[0],1000*6500/6625.591743761797)
  near(bars[1],1000)
  near(bars[2],bars[0])
  near(bars[3],0)
  pass('common-annual-scale')
  await expand('#or-ledger')
  const years=await page(()=>Array.from(document.querySelectorAll('#or-ledger .on-row'),e=>e.innerText))
  assert.equal(years.length,10)
  assert.equal(result.years.length,10)
  for(const [i,row] of result.years.entries()){
    assert.equal(row.year,2031+i)
    assert.ok(years[i].includes(String(row.year)))
    near(row.present,6500/1.05**(i+1))
  }
  pass('year-end-ledger-including-idle-plan')
  for(const [fee,choice] of [['6625.59','reserve'],['6625.60','keep'],['0','reserve']]){
    await edit('#or-annual',local(fee,'tr'))
    const row=await calculate(fee)
    assert.equal(row.decision,choice)
    if(fee==='6625.60'){
      const high=JSON.parse((await save('above.json')).bytes)
      assert.equal(high.markets.base.best.decision,'keep')
      assert.ok(high.markets.base.best.saving<0)
    }
    if(fee==='0')assert.equal((await data('#or-stress-best')).decision,'tie')
  }
  pass('one-cent-crossing-and-free-tie')
  const titles=new Set()
  for(const lang of ['en','de','tr']){
    await locale(lang)
    await absent('#or-panel')
    await setup(lang)
    await fill(lang)
    assert.equal((await calculate()).ceiling,'6625.59')
    titles.add(await page(()=>document.querySelector('#or-panel h4').innerText.trim()))
    const text=await page(()=>document.getElementById('or-panel').innerText)
    assert.ok(text.includes(source)&&text.includes(date)&&text.includes(local('6625.59',lang)))
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#or-source')
      await key('Tab',9)
      await frames()
      const info=await page(()=>{
        const root=document.documentElement,panel=document.getElementById('or-panel')
        const fields=[...panel.querySelectorAll('input')],buttons=[...panel.querySelectorAll('button')]
        return {width:innerWidth,language:panel.closest('[lang]').lang,
          labelled:fields.length===4&&fields.every(x=>!!x.labels?.[0]?.innerText.trim()),
          keyboard:document.activeElement.id==='or-run'&&document.activeElement.matches(':focus-visible'),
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
    await press('#or-clear')
    await restore(file,label)
    await wait(async()=>await value('or-source')===source,'restored offer',15000)
    assert.equal(await value('or-annual'),'6500,00')
    assert.equal(await value('or-date'),date)
    await blank()
    assert.equal(requests.length,count)
  }
  await reopen(first,'original')
  const altered=structuredClone(result)
  altered.markets.base.best.decision='keep'
  altered.markets.base.best.saving=-123
  altered.years[0].present=1
  const bytes=Buffer.from(JSON.stringify(altered)),path=join(out,'changed-results.json')
  await writeFile(path,bytes,{flag:'wx'})
  files['changed-results.json']=hash(bytes)
  await reopen({path,bytes},'changed-results')
  await calculate()
  assert.ok(first.bytes.equals((await save('replay.json')).bytes))
  pass('inputs-only-recalculation')
  await edit('#on-capacity','80')
  await absent('#or-panel')
  await press('#on-compare')
  await wait(()=>ready('#or-file'),'updated limit')
  const count=requests.length
  await restore(first,'other-capacity')
  await wait(()=>page(()=>document.getElementById('or-error')?.innerText.trim()),'changed limit refused',15000)
  assert.equal(requests.length,count)
  assert.equal(await value('or-annual'),'')
  await blank()
  pass('different-capacity-refused')
  await compare()
  await fill('tr')
  for(const action of ['edit','dispose']){
    pauseNext()
    await press('#or-run')
    await paused()
    if(action==='edit')await edit('#or-annual','7')
    else await selectShare(0)
    await resume()
    await blank()
    if(action==='edit')assert.equal(await value('or-annual'),'7')
    else await absent('#or-panel')
  }
  pass('late-reply-discarded')
  assert.ok(before.bytes.equals((await city('after.oecity')).bytes))
  assert.deepEqual(selections.map(x=>x.sha256),[hash(first.bytes),hash(bytes),hash(first.bytes)])
  assert.equal(await page(s=>[localStorage,sessionStorage].some(store=>Object.values(store).some(v=>v.includes(s))),source),false)
  const receipts=await transfers.finish()
  assert.deepEqual(receipts.map(r=>r.file),['before.oecity','offer.json','above.json','replay.json','after.oecity'])
  assert.equal(new Set(receipts.map(r=>r.guid)).size,5)
  pass('unchanged-project-bytes')
}
