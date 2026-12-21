/** Run on the real approved city before the outer unchanged-byte check.
 * Compare each exported quote with both the original outlet report and
 * independently discounted fees. No recorded total may drive a new solve. */
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export async function checkQuotes({
  dir,evidence,quotes,solves,hash,cake,original,liquidReport,unservedReport,
  page,wait,ready,frames,press,edit,expand,value,load,fill,run,selectShare,locale,
  width,focus,key,near,shot,download,restore,delay,release,
}){
  await mkdir(dir)
  const checks=[],layout=[]
  const pass=name=>{checks.push(name);console.log('QUOTE PASS:',name)}
  const freight={gate:'9',km:'30',rate:'0.1',source:'Örnek tarife B · 2031'}
  const fields=Object.keys(freight)
  const absent=async()=>assert.equal(await page(()=>!!document.querySelector('#fq-result,#fq-export')),false)
  const panels=async()=>{
    await expand('#fq-panel')
    await wait(()=>ready('#fq-gate'),'separate charges')
    await absent()
  }
  async function enter(language='tr'){
    await panels()
    for(const name of fields){
      assert.equal(await value('fq-'+name),'')
      await edit('#fq-'+name,name==='rate'&&language!=='en'?'0,1':freight[name])
    }
  }
  async function compare(offer,terms=freight,preferred='split',crossing='finite'){
    await absent()
    const count=quotes.length
    await press('#fq-run')
    const result=await wait(()=>page(()=>{
      const error=document.getElementById('fq-error')?.innerText
      if(error)throw Error(error)
      const root=document.getElementById('fq-result')
      return root&&{...root.dataset,
        rows:[...root.querySelectorAll('#fq-plans tbody tr')].map(r=>({...r.dataset}))}
    }),'recalculated quote')
    assert.equal(quotes.length,count+1)
    assert.deepEqual(quotes.at(-1),{...solves.at(-1),op:'outlet-quotes',focus:25,recovery:offer.recovery,
      outlet:offer.outlet,freight:terms})
    assert.equal(result.focus,'25')
    assert.equal(result.preferred,preferred)
    assert.equal(result.crossing,crossing)
    assert.deepEqual(result.rows.map(row=>[row.share,row.feasible]),offer.plans.map(p=>[String(p.share),String(p.feasible)]))
    await wait(()=>ready('#fq-export'),'quote export')
  }
  function verify(file,offer){
    const r=JSON.parse(file.bytes)
    assert.equal(r.schema,'oe-outlet-quotes/1')
    assert.deepEqual(r.delivered,offer)
    assert.deepEqual(r.freight,freight)
    assert.equal(r.projectWritten,false)
    assert.equal(r.externalAcceptance,'NOT_ASSERTED')
    assert.deepEqual([r.splitRate,r.unitDelta,r.preferred,r.crossing,r.breakEvenKm],[12,-3,'split','finite',60])
    assert.equal(r.years.length,10)
    for(const [i,y] of r.years.entries()){
      const t=offer.years[i].secondary
      assert.equal(y.year,2031+i)
      for(const [k,v] of Object.entries({tonneKm:30*t,gateCharge:9*t,haulCharge:3*t,
        splitCharge:12*t,delta:-3*t,pvDelta:-3*t/1.05**(i+1)}))near(y[k],v)
    }
    assert.equal(r.plans.length,5)
    const factor=r.years.reduce((sum,_,i)=>sum+1/1.05**(i+1),0)
    for(const [i,p] of r.plans.entries()){
      const base=offer.plans[i]
      assert.deepEqual([p.share,p.feasible],[base.share,base.feasible])
      near(p.tonneKm,base.secondary*30)
      // Annual volumes are constant in this teaching city.
      near(p.pvDelta,-3*base.secondary/10*factor)
      if(p.feasible){
        near(p.base,base.base+p.pvDelta)
        near(p.stress,base.stress+p.pvDelta)
      }else assert.deepEqual([p.base,p.stress,p.regret],[null,null,null])
    }
    const viable=r.plans.filter(p=>p.feasible)
    const best=key=>[...viable].sort((a,b)=>a[key]-b[key]||a.share-b.share)[0]
    for(const p of viable)near(p.regret,Math.max(p.base-best('base').base,p.stress-best('stress').stress))
    for(const key of ['base','stress','regret'])assert.equal(r.winners[key],best(key).share)
    return r
  }
  await enter()
  await compare(liquidReport)
  verify(await download('liquid.json'),liquidReport)
  pass('liquid-separate-fees')

  await load('cake','400')
  await fill(cake)
  await run(cake)
  await panels()
  const count=quotes.length
  for(const k of ['gate','km','rate'])await edit('#fq-'+k,freight[k])
  async function invalid(){
    await press('#fq-run')
    await wait(()=>page(()=>document.getElementById('fq-error')?.innerText.trim()),'invalid offer',15000)
    await absent()
    assert.equal(quotes.length,count)
  }
  await invalid()
  await edit('#fq-source',freight.source)
  await edit('#fq-rate','1,2.3')
  await invalid()
  await edit('#fq-rate','0,1')
  pass('invalid-and-missing')
  await compare(original)
  const first=await download('cake.json')
  const quote=verify(first,original)
  pass('cake-replacement')

  const headings=new Set()
  for(const language of ['en','de','tr']){
    await locale(language)
    await expand('#so-panel')
    await fill(cake)
    await run(cake)
    await enter(language)
    await compare(original)
    headings.add(await page(()=>document.querySelector('#fq-panel > summary').innerText.trim()))
    const selector='#fq-result details > summary'
    await press(selector)
    await wait(()=>page(()=>document.getElementById('fq-years')?.closest('details').open),'quote ledger')
    await frames()
    const cells=await page(()=>[...document.querySelectorAll('#fq-years tbody tr')].map(row=>{
      if(!row.getClientRects().length)throw Error('Hidden quote ledger')
      return [...row.cells].map(c=>c.innerText.trim())
    }))
    const formatter=new Intl.NumberFormat(language,{maximumFractionDigits:3})
    assert.deepEqual(cells,quote.years.map((y,i)=>[String(y.year),...[original.years[i].secondary,y.tonneKm,
      y.gateCharge,y.haulCharge,y.splitCharge,y.delta,y.pvDelta].map(n=>formatter.format(n))]))
    await press(selector)
    await wait(()=>page(()=>!document.getElementById('fq-years').closest('details').open),'quote ledger closed')
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#fq-gate')
      await key('Tab',9)
      await frames()
      const info=await page(keys=>{
        const root=document.documentElement,panel=document.getElementById('fq-panel')
        const inputs=keys.map(k=>document.getElementById('fq-'+k))
        const controls=inputs.concat(['run','clear','export'].map(k=>document.getElementById('fq-'+k)))
        return {language:panel.closest('[lang]').lang,width:innerWidth,
          overflow:Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth),
          labelled:inputs.every(el=>!!el.labels?.[0]?.innerText.trim()),
          height:Math.min(...controls.map(el=>el.getBoundingClientRect().height)),
          keyboard:panel.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')}
      },fields)
      assert.ok(info.language===language&&info.width===w&&info.overflow<=1&&info.labelled&&info.height>=44&&info.keyboard,
        JSON.stringify(info))
      layout.push(info)
    }
  }
  assert.equal(headings.size,3)
  await page(()=>document.activeElement.blur())
  await shot()
  pass('nine-keyboard-layouts')
  pass('annual-cells-three-locales')

  for(const [km,preferred] of [['60','tie'],['61','delivered']]){
    await edit('#fq-km',km)
    await compare(original,{...freight,km},preferred)
  }
  await edit('#fq-rate','0')
  await compare(original,{...freight,km:'61',rate:'0'},'split','always-split')
  pass('distance-crossover')
  await edit('#so-capacity','50')
  await absent()
  await run(unservedReport.outlet)
  await enter()
  await compare(unservedReport)
  verify(await download('unserved.json'),unservedReport)
  pass('unserved-exclusion')

  async function reopen(file,label){
    const n=quotes.length
    await press('#so-clear')
    await restore(file,label)
    await wait(async()=>await value('so-source')===cake.source,'restored outlet fields',15000)
    assert.equal(await page(()=>!!document.querySelector('#so-result,#fq-result,#fq-export')),false)
    await run(cake)
    await panels()
    for(const k of fields)assert.equal((await value('fq-'+k)).replace(',','.'),freight[k])
    assert.equal(quotes.length,n)
  }
  await reopen(first,'original')
  const altered=structuredClone(quote)
  altered.splitRate=-123
  altered.years[0].tonneKm=9999
  altered.delivered.plans[1].base=-123
  const bytes=Buffer.from(JSON.stringify(altered))
  const path=join(dir,'changed-results.json')
  await writeFile(path,bytes,{flag:'wx'})
  evidence.files['changed-results.json']=hash(bytes)
  await reopen({path,bytes},'changed-results')
  await compare(original)
  const replay=await download('replay.json')
  assert.ok(first.bytes.equals(replay.bytes))
  pass('inputs-only-recalculation')
  await selectShare(50)
  await restore(first,'other-share')
  await wait(()=>page(()=>document.getElementById('so-error')?.innerText.trim()),'wrong share refused',15000)
  await absent()
  pass('wrong-share-refused')
  await selectShare(25)
  await fill(cake)
  await run(cake)
  await enter()
  delay()
  await press('#fq-run')
  await release()
  await absent()
  assert.equal(await page(()=>!!document.querySelector('#fq-panel,#so-result')),false)
  pass('late-reply-discarded')

  assert.deepEqual(evidence.downloads.map(row=>row.file),['liquid.json','cake.json','unserved.json','replay.json'])
  assert.deepEqual(evidence.selections.map(s=>s.sha256),[hash(first.bytes),hash(bytes),hash(first.bytes)])
  assert.equal(await page(source=>[localStorage,sessionStorage].some(store=>Object.values(store).some(x=>x.includes(source))),freight.source),false)
  return {checks,layout}
}
