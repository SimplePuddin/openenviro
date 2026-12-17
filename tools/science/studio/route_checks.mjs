import assert from 'node:assert/strict'
import {join} from 'node:path'

export async function checkRoutes({go,ready,click,input,evaljs,pass,screenshot,viewport,
  choose,downloads,hash,download,send}){
  const set=(k,v)=>input('route-'+k,v)
  const result=()=>evaljs("document.getElementById('route-result').textContent")
  const cards=()=>evaljs("[...document.querySelectorAll('#route-result .route-amount')].map(x=>x.textContent)")
  const invalid=k=>go('route-preview','routes',"document.getElementById('route-"+k+"').getAttribute('aria-invalid')==='true'")
  await evaljs("new Promise(ok=>requestAnimationFrame(()=>{document.getElementById('city-route').focus();ok(true)}))")
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32})
  await ready('routes')
  assert.equal(await evaljs("document.getElementById('route-A-share').value"),'')
  await go('route-example','routes')
  await go('route-mode','routes')
  await set('A-share','51')
  await invalid('A-share')
  await set('A-share','50,0')
  await set('C-mode','reject')
  await invalid('C-mode')
  await set('C-mode','transfer')
  await set('C-capacity','1e-999')
  await invalid('C-capacity')
  await set('C-capacity','19')
  pass('Keyboard opens a blank routing editor and invalid allocation, intake and underflow are refused')
  for(const [k,x] of Object.entries({basePopulation:'100000',baseWasteRate:'1',annualPopulationGrowth:'0',note:'Routing demand'}))await set(k,x)
  const routeLayout=[],routeResults=[]
  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const item=await evaljs(`(()=>{
        const root=document.documentElement,c=[...document.querySelectorAll('.route-editor input,.route-editor select,.route-editor button')].filter(x=>x.getClientRects().length)
        return {language:root.lang,width:innerWidth,clientWidth:root.clientWidth,scrollWidth:root.scrollWidth,controls:c.length,
          minHeight:Math.min(...c.map(x=>x.getBoundingClientRect().height)),labels:c.filter(x=>x.tagName!=='BUTTON'&&!x.labels?.length).length}
      })()`)
      assert.ok(item.language===language&&item.width===width&&item.controls>=38&&!item.labels&&item.minHeight>=44&&item.scrollWidth<=item.clientWidth,JSON.stringify(item))
      assert.equal(await evaljs("document.getElementById('route-A-share').value"),'50,0')
      if(language==='en'&&width===1280){
        await evaljs("document.querySelector('.route-grid').scrollIntoView()")
        await screenshot('routes-editor.png')
      }
      routeLayout.push(item)
    }
  }
  await input('lang','en')
  pass('Routing inputs preserve labels and decimal drafts in three locales and nine layouts')
  await go('route-preview','preview')
  assert.match(await result(),/Shortfall · 1 t\/day/)
  assert.deepEqual(await cards(),['50 t/day','30 t/day','20 t/day','74 t/day'])
  assert.ok(await evaljs("!document.getElementById('city-route-csv')"))
  await go('cancel','routes')
  assert.equal(await evaljs("document.getElementById('route-C-capacity').value"),'19')
  await set('C-capacity','20')
  await set('C-mode','unknown')
  await set('capacity','60')
  await go('route-preview','preview')
  for(const [lang,phrase] of [['tr','Belirsiz yükün tamamı'],['de','Falls alle offenen Mengen'],['en','If all unresolved waste']]){
    await input('lang',lang)
    await viewport(lang==='tr'?320:1280)
    const observation=await evaljs(`(()=>{
      const panel=document.querySelector('#route-result .route-range')
      const root=document.documentElement
      return [panel.innerText,root.scrollWidth<=root.clientWidth,
        document.querySelector('#route-result .route-card:last-child').innerText,
        document.querySelector('#route-result .route-stats').innerText]
    })()`)
    assert.ok(observation[0].includes(phrase)&&observation[1])
    for(const n of ['54','74','14','2031'])assert.ok(observation[0].includes(n))
    assert.ok(observation[2].includes('≤')&&!observation[3].includes('980'))
    if(lang==='en'){
      assert.match(observation[3],/Undetermined/)
      assert.match(observation[0],/Shortfall/)
      assert.match(await result(),/known_disposal_only/)
      await evaljs("document.getElementById('route-result').scrollIntoView()")
      await screenshot('routes-uncertain.png')
    }
  }
  await go('cancel','routes')
  assert.ok(await evaljs(`['A','B','C'].every(k=>document.getElementById('route-'+k+'-share').getAttribute('aria-label').endsWith('Gate '+k))`))
  await set('C-mode','transfer')
  await set('capacity','80')
  pass('Unknown outlets distinguish known duty from conditional disposal without pricing or reassignment')
  await go('route-preview','preview')
  assert.match(await result(),/980,755/)
  await go('approve','project')
  pass('Three requested gate loads survive a shortfall and cancellation, then the approved revision prices both legs once')
  await go('route','routes')
  await set('basePopulation','110000')
  await set('note','Ten percent')
  await set('C-capacity','19')
  await go('route-preview','preview')
  assert.match(await result(),/Shortfall · 3 t\/day/)
  assert.match(await result(),/Historical result/)
  assert.match(await result(),/20 → 22 t\/day/)
  await go('approve','project')
  assert.deepEqual(await cards(),['55 t/day','33 t/day','22 t/day','81.4 t/day'])
  await go('undo','project',"!document.getElementById('city-redo').disabled")
  assert.match(await result(),/980,755/)
  await go('redo','project',"document.getElementById('city-redo').disabled")
  assert.match(await result(),/Shortfall · 3 t\/day/)
  await go('undo','project',"!document.getElementById('city-redo').disabled")
  pass('Joint demand and gate changes retain historical values and undo and redo recalculate the full network')
  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const item=await evaljs(`(()=>{
        const root=document.documentElement,area=document.getElementById('route-result')
        for(const d of area.querySelectorAll('details'))d.open=true
        area.scrollIntoView()
        return {language:root.lang,width:innerWidth,clientWidth:root.clientWidth,scrollWidth:root.scrollWidth,
          tables:[...area.querySelectorAll('tbody')].map(e=>e.rows.length),regions:area.querySelectorAll('[role=region][tabindex="0"]').length}
      })()`)
      assert.ok(item.scrollWidth<=item.clientWidth&&item.regions===2,JSON.stringify(item))
      assert.deepEqual(item.tables,[3,20])
      if(language==='tr'&&width===320)await screenshot('routes-mobile-tr.png')
      if(language==='en'&&width===1280)await screenshot('routes-results.png')
      routeResults.push(item)
    }
  }
  await input('lang','en')
  pass('Routing flow and annual tables are keyboard reachable without page overflow in all nine layouts')
  const file=await download('route-file','OpenEnviro_Routing.oecity')
  const csv=await download('route-csv','OpenEnviro_Routing.csv')
  assert.equal(csv.toString().trim().split('\r\n').length,81)
  assert.ok(csv.toString().includes(hash(file)))
  await go('home','home')
  await choose('city-copy-file',join(downloads,'OpenEnviro_Routing.oecity'))
  await go('restore','preview')
  assert.match(await result(),/980,755/)
  await go('approve','project')
  await go('redo','project',"document.getElementById('city-redo').disabled")
  assert.match(await result(),/Shortfall · 3 t\/day/)
  pass('Actual routing downloads bind the recovery file and CSV and restore future edits into a separate project')
  return {routeLayout,routeResults,routeFiles:[hash(file),hash(csv)]}
}
