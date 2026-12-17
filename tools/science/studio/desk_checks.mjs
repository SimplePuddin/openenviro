/** Runs inside the existing isolated Chromium session, after the finance scenarios. */
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {inspectProjectArchive} from '../../../packages/core/src/projectArchive.ts'
import {parseFacilityProfile} from '../../../apps/web/src/studioFacility.ts'

export async function checkCity({click,input,evaljs,until,pass,screenshot,viewport,choose,downloads,hash,fixture}){
  const layout=[]
  const ready=async(page,condition='true')=>until(()=>evaljs(
    "document.getElementById('cityDesk').dataset.page==='"+page+"'&&document.getElementById('cityDesk').getAttribute('aria-busy')==='false'&&("+condition+")"),page)
  const go=async(id,page,test)=>{await click('city-'+id);await ready(page,test)}
  const value=k=>evaljs("document.getElementById('city-"+k+"').value")
  await viewport(1280);await input('lang','en');await click('deskOpen');await ready('home')
  await screenshot('city-home.png')
  await go('blank','edit');assert.equal(await value('title'),'')
  await go('mode-2','edit')
  assert.ok(await evaljs("[...document.querySelectorAll('#city-fields input')].length===16&&[...document.querySelectorAll('#city-fields input')].every(x=>x.value==='')"))
  await go('preview','edit',"document.getElementById('city-title').getAttribute('aria-invalid')==='true'")
  await go('discard','home')
  pass('City starts empty and missing fields cannot create a project')
  await go('rural','edit');await go('preview','preview');await go('approve','project')
  assert.match(await evaljs("document.getElementById('city-output').textContent"),/^3[.,]25 /)
  await go('edit','edit');await go('mode-2','edit')
  await input('city-baseWasteRate','1,2.5');await input('city-note','Screening 02')
  await go('preview','edit',"document.getElementById('city-baseWasteRate').getAttribute('aria-invalid')==='true'")
  await input('city-baseWasteRate','1,25');await input('city-basePopulation','10000')
  await input('city-recyclingFraction','20')
  await go('home','home');await go('resume','edit')
  assert.equal(await value('baseWasteRate'),'1,25')
  await input('city-search','basePopulation')
  assert.equal(await evaljs("document.querySelectorAll('#city-fields input').length"),1)
  await input('city-search','')
  pass('City search and tab recovery preserve a decimal draft after invalid input')
  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const item=await evaljs(`(()=>{
        const root=document.documentElement;
        const items=[...document.querySelectorAll('#cityDesk button,#cityDesk input,#cityDesk select')].filter(x=>x.getClientRects().length);
        return {language:root.lang,width:innerWidth,clientWidth:root.clientWidth,scrollWidth:root.scrollWidth,controls:items.length,minHeight:Math.min(...items.map(x=>x.getBoundingClientRect().height)),labels:items.filter(x=>x.tagName==='INPUT'&&!x.labels?.length).length}
      })()`)
      assert.equal(item.language,language);assert.ok(item.scrollWidth<=item.clientWidth&&item.controls>=20&&item.minHeight>=44&&item.labels===0,JSON.stringify(item))
      assert.equal(await value('baseWasteRate'),'1,25')
      if(language==='tr'&&width===320){
        await evaljs("document.getElementById('city-baseWasteRate').scrollIntoView({block:'center'})");await screenshot('city-mobile-tr.png')
      }
      layout.push(item)
    }
  }
  await input('lang','en')
  pass('City inputs retain labels and raw values in three languages and nine layouts')
  await go('preview','preview');await go('cancel','edit')
  assert.equal(await value('basePopulation'),'10000')
  await go('preview','preview');await go('approve','project')
  const daily=()=>evaljs("document.getElementById('city-output').textContent")
  assert.match(await daily(),/^12\.5 /)
  await go('undo','project',"!document.getElementById('city-redo').disabled")
  assert.match(await daily(),/^3\.25 /)
  await go('redo','project',"document.getElementById('city-redo').disabled")
  assert.match(await daily(),/^12\.5 /)
  pass('City preview cancel undo and redo preserve the approved city mass')
  await go('teach','preview');await go('approve','project')
  await screenshot('city-results.png')
  await go('fork','preview');await go('cancel','project')
  const download=async(id,name)=>{
    const path=join(downloads,name)
    await go(id,'project')
    await until(()=>existsSync(path),'city file '+name)
    return readFile(path)
  }
  const archive=await download('archive','OpenEnviro_City.openenviro')
  const profile=await download('profile','OpenEnviro_City.oeprofile.json')
  const a=await inspectProjectArchive(new Uint8Array(archive))
  assert.equal(a.replay.summary.dailyGenerated,12.5)
  assert.equal(a.document.revision,5)
  assert.deepEqual(parseFacilityProfile(JSON.parse(profile)).base,a.document)
  pass('Downloaded city and facility files replay the same revision in the core')
  await click('city-send')
  await until(()=>evaljs("document.getElementById('cityDesk').hidden&&model?.revision===5&&model.years[0].daily===12.5&&!document.getElementById('ack').checked&&!runs.length"),'bound handoff')
  await click('deskOpen');await ready('project',"!document.getElementById('cityDesk').hidden")
  await go('home','home')
  await choose('city-file',join(fixture,'review.json'))
  await go('import','home',"!!document.querySelector('#city-message[role=alert]')")
  await choose('city-file',join(downloads,'OpenEnviro_City.openenviro'))
  await go('import','preview');await go('approve','project')
  assert.match(await daily(),/^12\.5 /)
  assert.ok(await evaljs("document.querySelectorAll('#city-compare option').length===2&&!document.getElementById('city-send')"))
  pass('Handoff requires consent and archive restore opens a separate city after invalid file refusal')
  await go('home','home')
  await go('recent-1','project')
  const recovery=await download('backup','OpenEnviro_City.oecity')
  const [magic,sum,body]=recovery.toString('utf8').split('\n')
  assert.equal(magic,'OE-CITY/1');assert.equal(sum,hash(Buffer.from(body)))
  assert.deepEqual(JSON.parse(body).current.doc,a.document)
  assert.equal(JSON.parse(body).past.length,2)
  assert.deepEqual(JSON.parse(body).past.map(s=>s.doc.revision),[3,4])
  await go('home','home')
  await choose('city-copy-file',join(downloads,'OpenEnviro_City.openenviro'))
  await go('restore','home',"!!document.querySelector('#city-message[role=alert]')")
  await choose('city-copy-file',join(downloads,'OpenEnviro_City.oecity'))
  await go('restore','preview')
  assert.ok(await evaljs("document.getElementById('cityDesk').textContent.includes('"+hash(recovery)+"')"))
  await go('approve','project')
  assert.ok(await evaljs("document.querySelectorAll('#city-compare option').length===3&&!!document.getElementById('city-send')"))
  await go('undo','project',"!document.getElementById('city-send')")
  assert.match(await daily(),/^12\.5 /)
  await go('redo','project',"!!document.getElementById('city-send')")
  pass('Recovery file restores approved inputs and undo history under a separate project identity')
  return {cityLayout:layout,cityArchive:hash(archive),cityProfile:hash(profile),cityRecovery:hash(recovery)}
}
