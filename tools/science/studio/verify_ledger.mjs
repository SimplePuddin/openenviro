/** Use downloaded JSON bytes in a second, explicitly read-only control. */
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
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
  async function select(file,label){
    const n=requests.length
    const before=await current()
    await restore(file,label,'#ov-file',ledger.selections)
    await wait(()=>ready('#ov-run'),'ledger selected')
    await frames()
    await empty()
    assert.equal(requests.length,n)
    assert.deepEqual(await current(),before)
  }
  async function check(file,state,printed=''){
    const before=await current()
    const n=requests.length
    const {op,term,...inputs}=requests.findLast(v=>v.op==='outlet-regret')
    await press('#ov-run')
    await wait(async()=>await ready('#ov-run')&&await status(),'ledger check',45000)
    assert.equal(await status(),state,await page(()=>document.querySelector('#ov-status').innerText))
    assert.equal(requests.length,n+1)
    const {record,...request}=requests.at(-1)
    assert.deepEqual(request,{op:'outlet-check',inputs,term,printed,confirm:true})
    assert.equal(record,file.bytes.toString('base64'))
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
  return {negative,localized}
}
