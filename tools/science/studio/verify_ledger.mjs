/** Use downloaded JSON bytes in a second, explicitly read-only control. */
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export function ledgerChecks({page,press,edit,wait,ready,requests,restore,frames,files,out,
  hash,pauseNext,paused,resume,focus,key,width,shot,pass,ledger}){
  const current=()=>page(()=>({
    plan:document.querySelector('#ob-plan').value,
    year:document.querySelector('#ob-start').value,
    consent:document.querySelector('#ob-consent').checked,
    files:document.querySelector('#ob-output').innerText,
    term:[...document.querySelectorAll('#ot-panel form input')].map(e=>e.value)
  }))
  const status=()=>page(()=>document.querySelector('#ov-status').dataset.state)
  async function empty(){
    assert.equal(await status(),undefined)
    assert.equal(await page(()=>document.querySelector('#ov-output').childElementCount),0)
  }
  const snapshot=()=>page(()=>{
    const {sha256,bytes}=document.querySelector('#ov-file').dataset
    return sha256?{sha256,bytes:Number(bytes)}:null
  })
  const diagnostic=async(label,n)=>JSON.stringify({label,requests:requests.length-n,
    ...await page(()=>{
      const {state,phase,error}=document.querySelector('#ov-status').dataset
      return {language:document.querySelector('#investment').lang,state,phase,error}
    })})
  async function select(file,label){
    const n=requests.length
    const before=await current()
    await restore(file,label,'#ov-file',ledger.selections)
    await wait(async()=>await ready('#ov-run')||await status(),'ledger selected '+label)
    const witness=ledger.selections.at(-1)
    witness.snapshot=await snapshot()
    assert.deepEqual(witness.snapshot,{bytes:file.bytes.length,sha256:hash(file.bytes)},await diagnostic(label,n))
    assert.ok(await ready('#ov-run'))
    await frames()
    await empty()
    assert.equal(requests.length,n)
    assert.deepEqual(await current(),before)
  }
  async function check(file,state,printed=''){
    const before=await current()
    const n=requests.length
    const {op,term,...inputs}=requests.findLast(v=>v.op==='outlet-regret')
    const label=ledger.selections.at(-1).label
    const unchanged=async()=>assert.ok((await readFile(file.path)).equals(file.bytes),'Ledger bytes changed on disk '+label)
    await unchanged()
    await press('#ov-run')
    await wait(async()=>await ready('#ov-run')&&await status(),'ledger check',45000)
    const detail=await diagnostic(label,n)
    await unchanged()
    assert.equal(requests.length,n+1,detail)
    const {record,...request}=requests.at(-1)
    assert.deepEqual(request,{op:'outlet-check',inputs,term,printed,confirm:true})
    assert.ok(record===file.bytes.toString('base64'),'Ledger request bytes changed '+detail)
    assert.equal(await status(),state,detail)
    assert.deepEqual(await snapshot(),{bytes:file.bytes.length,sha256:hash(file.bytes)},detail)
    assert.deepEqual(await current(),before)
    const text=await page(()=>document.querySelector('#ov-output').innerText)
    if(state==='match'){
      const doc=JSON.parse(file.bytes)
      const lang=await page(()=>document.querySelector('#investment').lang)
      const cash=new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2})
      for(const v of [hash(file.bytes),'2031–2040',...Object.values(doc.selected.cost).map(x=>cash.format(x))])
        assert.ok(text.includes(v),v)
      if(doc.choice.start)assert.ok(text.includes(String(doc.choice.start)))
      assert.deepEqual(await page(()=>[...document.querySelectorAll('#ov-output b')].slice(0,2).map(v=>v.innerText)),
        ['10',String(doc.years.filter(y=>y.covered).length)])
    }else assert.equal(text,'')
    ledger.results.push({state,sha256:hash(file.bytes),printed})
  }
  async function clear(){
    await press('#ov-clear')
    await empty()
    assert.ok(!await ready('#ov-run'))
    assert.equal(await snapshot(),null)
    assert.ok(await page(()=>!document.querySelector('#ov-file').files.length&&
      !document.querySelector('#ov-stamp').value&&document.activeElement.id==='ov-file'))
  }
  async function negative({json}){
    assert.ok(!await ready('#ov-run'))
    await select(json,'printed')
    const n=requests.length
    await edit('#ov-stamp','short')
    await press('#ov-run')
    assert.equal(await status(),'digest')
    assert.equal(requests.length,n)
    const sha=hash(json.bytes)
    await edit('#ov-stamp',sha.toUpperCase())
    await check(json,'match',sha)
    assert.ok(await page(()=>document.querySelector('#ov-status').innerText.includes('basılı')))
    pass('explicit-ledger-replay-and-printed-digest')
    await edit('#ov-stamp','0'.repeat(64))
    await empty()
    await check(json,'printed','0'.repeat(64))
    await clear()
    pass('changed-digest-clears-and-refuses')
    const replacements=[
      ['year','"year":2035','"year":2036'],
      ['plan','"base":4515400.101408032,"stress":4695992.784775999','"base":4515400.111408032,"stress":4695992.784775999'],
      ['context','"annual":"6500.00"','"annual":"6500.01"'],
      ['invalid','"covered":true','"covered":false,"covered":true']
    ]
    for(const [expected,from,to] of replacements){
      const name='ledger-'+expected+'.json'
      const bytes=Buffer.from(json.bytes.toString().replace(from,to))
      assert.ok(!bytes.equals(json.bytes))
      const path=join(out,name)
      await writeFile(path,bytes,{flag:'wx'})
      files[name]=hash(bytes)
      await select({path,bytes},expected)
      await check({path,bytes},expected)
      if(expected==='year')assert.ok(await page(()=>document.querySelector('#ov-status').innerText.includes('2035')))
    }
    pass('wrong-year-total-quote-and-duplicate-rejected')
    await select(json,'late')
    pauseNext('outlet-check')
    await press('#ov-run')
    await paused()
    await clear()
    await resume()
    await empty()
    pass('clearing-file-discards-late-check')
  }
  async function localized({json,tag}){
    await select(json,'check-'+tag)
    await check(json,'match')
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#ov-stamp')
      await key('Tab',9)
      await frames()
      const layout=await page(()=>{
        const panel=document.querySelector('#ov-panel'),root=document.documentElement
        const buttons=[...panel.querySelectorAll('button')],inputs=[...panel.querySelectorAll('input')]
        return {language:panel.closest('[lang]').lang,width:innerWidth,
          keyboard:document.activeElement.id==='ov-run'&&document.activeElement.matches(':focus-visible'),
          labelled:inputs.length===2&&inputs.every(e=>!!e.labels[0]?.innerText.trim())&&
            buttons.length===2&&buttons.every(e=>!!e.innerText.trim()),
          height:Math.min(...[...buttons,...inputs].map(e=>e.getBoundingClientRect().height)),
          overflow:Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth)}
      })
      assert.ok(layout.width===w&&layout.language===tag&&layout.keyboard&&layout.labelled&&
        layout.height>=44&&layout.overflow<=1,JSON.stringify(layout))
      ledger.layout.push(layout)
      if(w==={tr:320,en:1280,de:768}[tag])await shot(tag,'ov-panel','ledger-')
    }
    await clear()
  }
  async function pair(a,b,lang){
    await select(a.json,'base-'+lang)
    await check(a.json,'match')
    await press('#od-pin')
    await empty()
    assert.equal(await snapshot(),null)
    assert.ok(!await ready('#ov-run'))
    assert.ok(await page(()=>document.activeElement.id==='ov-file'))
    if(lang==='tr'){
      await select(a.json,'repeat')
      await check(a.json,'match')
      assert.ok(await page(()=>!document.querySelector('#od-result')&&document.querySelector('#od-panel').innerText.includes('başka')))
      await edit('#ov-stamp','0'.repeat(64))
      await check(a.json,'printed','0'.repeat(64))
      assert.ok(await page(()=>!document.querySelector('#od-result')))
      await edit('#ov-stamp','')
    }
    await select(b.json,'second-'+lang)
    await check(b.json,'match')
    const before=await current()
    const result=await page(()=>({
      digests:[...document.querySelectorAll('#od-panel code')].map(v=>v.innerText.split(' ').at(-1)),
      totals:['base','stress','initial','prepaid','fees'].map(k=>document.getElementById('od-'+k)?.innerText),
      rows:[...document.querySelectorAll('#od-annual tbody tr')].map(r=>[...r.cells].map(c=>c.innerText))
    }))
    const cash=new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2})
    const mass=new Intl.NumberFormat(lang,{maximumFractionDigits:6})
    const eur=x=>(x>0?'+':'')+cash.format(x)+' €'
    const t=x=>(x>0?'+':'')+mass.format(x)
    const diff=['base','stress'].map(k=>b.d.selected.cost[k]-a.d.selected.cost[k])
    diff.push(b.d.capital-a.d.capital,b.d.upfront-a.d.upfront,b.d.selected.fee-a.d.selected.fee)
    assert.deepEqual(result.digests,[hash(a.json.bytes),hash(b.json.bytes)])
    assert.deepEqual(result.totals,diff.map(eur))
    assert.deepEqual(result.rows,b.d.years.map((y,i)=>{
      const x=a.d.years[i]
      return [String(y.year),...['generated','primary','secondary'].map(k=>t(y[k]-x[k])),
        ...['charge','annual','feePV'].map(k=>eur(y[k]-x[k])),eur(y.pv.base-x.pv.base),eur(y.pv.stress-x.pv.stress)]
    }))
    const layouts=[]
    for(const w of [320,768,1280]){
      await width(w)
      await focus('#od-panel .od-scroll')
      await frames()
      const item=await page(()=>{
        const panel=document.querySelector('#od-panel'),root=document.documentElement
        return {width:innerWidth,lang:panel.closest('[lang]').lang,
          keyboard:document.activeElement.matches('#od-panel .od-scroll'),
          columns:panel.querySelectorAll('th[scope=col]').length,
          wholeYears:[...panel.querySelectorAll('th[scope=row]')].every(e=>{
            const text=document.createRange()
            text.selectNodeContents(e)
            return text.getClientRects().length===1
          }),
          overflow:Math.max(root.scrollWidth-root.clientWidth,panel.scrollWidth-panel.clientWidth)}
      })
      assert.ok(item.width===w&&item.lang===lang&&item.keyboard&&item.columns===9&&item.wholeYears&&item.overflow<=1,JSON.stringify(item))
      layouts.push(item)
      if(w==={tr:1280,en:320,de:768}[lang])await shot(lang,'od-panel','pair-')
    }
    ;(ledger.pairs??=[]).push({lang,digests:result.digests,diff,rows:result.rows.length,layouts})
    assert.deepEqual(await current(),before)
    await edit('#ov-stamp','a')
    assert.ok(await page(()=>!document.querySelector('#od-result')))
    await clear()
    assert.ok(await page(()=>!document.querySelector('#od-panel').childElementCount))
  }
  return {negative,localized,pair}
}
