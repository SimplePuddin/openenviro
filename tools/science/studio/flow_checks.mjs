import assert from 'node:assert/strict'
import {join} from 'node:path'

export async function checkFlow({go,input,evaljs,pass,screenshot,viewport,choose,downloads,hash,download,send,ready}){
  const set=(k,x)=>input('flow-'+k,x)
  const text=()=>evaljs("document.getElementById('flow-result').innerText")
  const value=i=>evaljs("document.getElementById('flow-mass-"+i+"').innerText")
  const invalid=k=>go('flow-preview','flow',"document.getElementById('flow-"+k+"').getAttribute('aria-invalid')==='true'")
  await go('undo','project',"!document.getElementById('city-redo').disabled")
  await evaljs("new Promise(ok=>requestAnimationFrame(()=>{document.getElementById('city-flow').focus();ok(true)}))")
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32})
  await ready('flow')
  assert.equal(await evaljs("document.getElementById('flow-0-name').value"),'')
  await go('flow-demo','flow')
  await set('0-share','61')
  await invalid('0-share')
  await set('0-share','60,0')
  await set('1-C','98')
  await invalid('1-C')
  assert.ok(await evaljs("document.getElementById('flow-1-C').closest('details').open"))
  await set('1-C','45')
  await go('flow-back','project')
  await go('flow','flow')
  await go('flow-mode','flow')
  pass('Sorting editor opens from keyboard and exposes a bad wet split or hidden element total without losing draft')
  const flowLayout=[],flowResults=[]
  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const r=await evaljs(`(()=>{
        const d=document.documentElement,inputs=[...document.querySelectorAll('#cityDesk input,#cityDesk select')]
        return {language:d.lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,controls:inputs.length,
          minHeight:Math.min(...inputs.map(c=>c.getBoundingClientRect().height)),labels:inputs.filter(c=>!c.labels?.length).length}
      })()`)
      assert.ok(r.language===language&&r.width===width&&r.controls>=36&&r.minHeight>=44&&!r.labels&&r.scrollWidth<=r.clientWidth,JSON.stringify(r))
      assert.equal(await evaljs("document.getElementById('flow-0-share').value"),'60,0')
      flowLayout.push(r)
      if(language==='en'&&width===1280){
        await evaljs("document.querySelector('.flow-editor').scrollIntoView()")
        await screenshot('flow-editor.png')
      }
    }
  }
  await input('lang','en')
  pass('Two-component drafts and dry fractions remain labelled at three widths in all locales')
  await set('purity','95')
  await set('excess','unresolved')
  await go('flow-preview','preview')
  assert.match(await text(),/Below minimum purity/)
  assert.match(await text(),/Cost withheld/)
  assert.match(await value(2),/^7,592 /)
  assert.ok(await evaljs("!document.getElementById('city-flow-years')"))
  await go('cancel','flow')
  assert.equal(await evaljs("document.getElementById('flow-purity').value"),'95')
  await set('purity','90');await set('excess','common')
  await go('flow-preview','preview')
  assert.match(await value(0),/^6,570 /)
  assert.match(await value(1),/^11,680 /)
  await go('approve','project')
  assert.match(await text(),/Receiver capacity exceeded/)
  pass('A refused lot remains unpriced until explicit redirection and approval of the capped receiver')
  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const r=await evaljs(`(()=>{
        const d=document.documentElement,p=document.getElementById('flow-result')
        for(const x of p.querySelectorAll('details'))x.open=true
        p.scrollIntoView()
        return {language:d.lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
          rows:[...p.querySelectorAll('tbody')].map(t=>t.rows.length),regions:p.querySelectorAll('[role=region][tabindex="0"][aria-label]').length}
      })()`)
      assert.ok(r.language===language&&r.width===width&&r.scrollWidth<=r.clientWidth&&r.regions===4,JSON.stringify(r))
      assert.deepEqual(r.rows,[2,12,20,2])
      flowResults.push(r)
      if(language==='tr'&&width===320)await screenshot('flow-mobile-tr.png')
      if(language==='tr'&&width===1280)await screenshot('flow-results-tr.png')
    }
  }
  await input('lang','en')
  pass('Sorting outputs and parallel ledgers have labelled keyboard regions in all nine layouts')
  await go('flow','flow')
  await set('hours','0')
  await go('flow-preview','preview')
  assert.match(await text(),/Historical receiver load/)
  await go('approve','project')
  assert.match(await value(1),/^18,250 /)
  await go('undo','project')
  assert.match(await value(0),/^6,570 /)
  pass('Closing a sorting line transfers feed once to bypass and undo restores the receiver')
  const files=[]
  for(const [id,suffix,n] of [['file','.oecity',0],['years','_Years.csv',21],['ledger','_Ledger.csv',101]]){
    const b=await download('flow-'+id,'OpenEnviro_Flow'+suffix)
    if(n){
      assert.equal(b.toString().trim().split('\r\n').length,n)
      assert.ok(b.toString().includes(files[0]))
    }else assert.ok(b.toString().startsWith('OE-CITY/3\n'))
    files.push(hash(b))
  }
  await go('home','home')
  await choose('city-copy-file',join(downloads,'OpenEnviro_Flow.oecity'))
  await go('restore','preview')
  assert.match(await value(0),/^6,570 /)
  await go('approve','project')
  await go('redo','project')
  assert.match(await value(1),/^18,250 /)
  await go('flow-drop','preview')
  await go('approve','project')
  assert.ok(await evaljs("!document.getElementById('flow-result')&&!!document.getElementById('route-result')"))
  await go('undo','project')
  assert.match(await value(1),/^18,250 /)
  pass('Both verified CSVs match the downloaded V3 history and a restored line can be removed and undone')
  return {flowLayout,flowResults,flowFiles:files}
}
