import {checkPlant} from './plant_checks.mjs'
import {checkTail} from './tail_checks.mjs'
import {checkFlow} from './flow_checks.mjs'
/** Runs inside the existing isolated Chromium session, after the finance scenarios. */
import {checkRoutes} from './route_checks.mjs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFile,rename} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {inspectProjectArchive} from '../../../packages/core/src/projectArchive.ts'
import {parseFacilityProfile} from '../../../apps/web/src/studioFacility.ts'

export async function checkCity({click,input,evaljs,until,pass,screenshot,viewport,choose,downloads,hash,fixture,send}){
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
    let previous
    // Chromium can reserve an empty final filename before writing the download.
    return until(async()=>{
      if(!existsSync(path)||existsSync(path+'.crdownload'))return false
      const data=await readFile(path)
      if(data.length&&previous?.equals(data))return data
      previous=data
      return false
    },'complete city file '+name)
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
  await go('joint','joint')
  const jointInput=(k,x)=>input('city-joint-'+k,x)
  await jointInput('price','1e-999')
  await go('joint-preview','joint',"document.getElementById('city-joint-price').getAttribute('aria-invalid')==='true'")
  await jointInput('price','5,25')
  await jointInput('years','3.5')
  await go('joint-preview','joint',"document.getElementById('city-joint-years').getAttribute('aria-invalid')==='true'")
  await jointInput('years','25')
  await jointInput('source','Site B')
  for(const [name,x] of Object.entries({annualPopulationGrowth:'5',designYear:'2031',note:'Demand A',directCapacity:'8',sortCapacity:'12',
    sortCapital:'5000',sortFixed:'100',directVariable:'5',landfill:'9',yield:'50'}))await jointInput(name,x)
  await go('back','project')
  await go('joint','joint')
  assert.equal(await value('joint-price'),'5,25')
  pass('Shared editor rejects underflow and fractional years and keeps both draft sections')
  const capacityLayout=[]
  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const item=await evaljs(`(()=>{
        const root=document.documentElement,items=[...document.querySelectorAll('#cityDesk input,#cityDesk button')];
        return {language:root.lang,width:innerWidth,clientWidth:root.clientWidth,scrollWidth:root.scrollWidth,controls:items.length,minHeight:Math.min(...items.map(x=>x.getBoundingClientRect().height)),labels:items.filter(x=>x.tagName==='INPUT'&&!x.labels?.length).length}
      })()`)
      assert.equal(item.language,language)
      assert.ok(item.scrollWidth<=item.clientWidth&&item.controls>=28&&item.minHeight>=44&&item.labels===0,JSON.stringify(item))
      assert.equal(await value('joint-price'),'5,25')
      if(language==='tr'&&width===320){
        await evaljs("document.getElementById('city-joint-price').scrollIntoView({block:'center'})")
        await screenshot('capacity-mobile-tr.png')
      }
      if(language==='en'&&width===1280){
        await evaljs('window.scrollTo(0,0)');await screenshot('capacity-editor.png')
      }
      capacityLayout.push(item)
    }
  }
  await input('lang','en')
  pass('Facility and city labels and decimal drafts survive three locales and nine widths')
  await go('joint-preview','preview')
  const first=()=>evaljs("document.getElementById('city-first-limit')?.textContent")
  assert.match(await first(),/2032/)
  assert.ok(!await evaljs("!!document.getElementById('city-splits-csv')"))
  await go('cancel','joint')
  assert.equal(await value('joint-directCapacity'),'8')
  await jointInput('budget','0')
  await go('joint-preview','preview')
  assert.ok(await evaljs("document.getElementById('city-capacity').textContent.includes('0 / 21')&&!document.getElementById('city-first-limit')"))
  await go('cancel','joint')
  await jointInput('budget','18500000')
  pass('Zero capital blocks every split and cancellation preserves both parts of the revision')
  await go('joint-preview','preview');await go('approve','project')
  assert.match(await daily(),/^13\.125 /);assert.match(await first(),/2032/)
  await evaljs("document.getElementById('city-capacity').scrollIntoView({block:'start'})")
  await screenshot('capacity-results.png')
  const capacityWidths=[]
  for(const width of [320,768,1280]){
    await viewport(width)
    const info=await evaljs(`(()=>{
      const root=document.documentElement,p=document.getElementById('city-capacity');
      for(const d of p.querySelectorAll('details'))d.open=true;
      return [root.scrollWidth<=root.clientWidth,...Array.from(p.querySelectorAll('tbody'),x=>x.rows.length)]
    })()`)
    assert.deepEqual(info,[true,20,21]);capacityWidths.push(width)
  }
  pass('A shared revision displays every design split and the first year of excess demand')
  const splits=await download('splits-csv','OpenEnviro_Allocations.csv')
  const years=await download('years-csv','OpenEnviro_Capacity.csv')
  const second=async(id,ext)=>{
    const name='OpenEnviro_City.'+ext,tmp=join(downloads,'first-'+name)
    await rename(join(downloads,name),tmp)
    const data=await download(id,name)
    await rename(join(downloads,name),join(downloads,'OpenEnviro_Capacity.'+ext))
    await rename(tmp,join(downloads,name))
    return data
  }
  const updated=await second('profile','oeprofile.json')
  const cityNew=await second('archive','openenviro')
  const profileNew=parseFacilityProfile(JSON.parse(updated))
  assert.equal(profileNew.base.revision,8)
  assert.deepEqual((await inspectProjectArchive(new Uint8Array(cityNew))).document,profileNew.base)
  assert.equal(profileNew.draft.raw.price,'5.25')
  const entries=splits.toString().trim().split('\r\n').slice(1).map(x=>x.split(','))
  assert.equal(entries.length,21);assert.equal(entries.filter(r=>r[2]==='ok').length,6)
  assert.equal(entries.find(x=>x[11]==='1')[0],'35')
  assert.equal(years.toString().trim().split('\r\n').length,21)
  pass('Both CSV downloads and the exported profile refer to the same reviewed city revision')
  await go('undo','project',"!document.getElementById('city-redo').disabled")
  assert.match(await daily(),/^12\.5 /)
  assert.doesNotMatch(await first(),/2032/)
  await go('redo','project',"document.getElementById('city-redo').disabled")
  assert.match(await daily(),/^13\.125 /);assert.match(await first(),/2032/)
  pass('Undo and redo recalculate facility bottlenecks and city totals together')

  const routing=await checkRoutes({go,ready,click,input,evaljs,pass,screenshot,viewport,choose,downloads,hash,download,send})
  const flow=await checkFlow({go,ready,input,evaljs,pass,screenshot,viewport,choose,downloads,hash,download,send})
  const tail=await checkTail({go,ready,input,evaljs,pass,screenshot,viewport,choose,downloads,hash,download,send})
  const plant=await checkPlant({go,ready,input,evaljs,pass,screenshot,viewport,choose,downloads,hash,download,send})
  return {...plant,...tail,...flow,...routing,capacityLayout,capacityWidths,capacityFiles:[cityNew,updated,splits,years].map(x=>hash(x)),
    cityLayout:layout,cityArchive:hash(archive),cityProfile:hash(profile),cityRecovery:hash(recovery)}
}
