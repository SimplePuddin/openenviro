import {compostExample} from '../science/studio/plant_example.mjs'
import {networkExample} from '../science/studio/network_example.mjs'
import {pathToFileURL} from 'node:url'
/** Actual Annex navigation, privacy, recovery and file transfer in Chromium. */
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import {syntheticProjectDraft} from '../../packages/core/src/projectTemplates.ts'
import {editProjectDocument,projectDocumentFromDraft} from '../../packages/core/src/projectSchema.ts'
import {serializeProjectJson} from '../../packages/core/src/projectArchiveFormat.ts'
import {sampleFacility,exportFacilityProfile} from '../../apps/web/src/studioFacility.ts'

export async function checkProjects({evaluate,send,until,viewport,screenshot,pass,sha,downloads,out,staged,manifest,requests,catalogUrl}){
  const page=await readFile(join(staged,'studios/projects.html'))
  const app=await readFile(join(staged,'index.html'),'utf8')
  for(const lang of ['en','tr','de']){
    assert.ok(app.includes('href="./studios/projects.html#'+lang+'"'))
    assert.ok(await evaluate('!!document.querySelector(\'a[href="projects.html#'+lang+'"]\')'))
  }
  assert.deepEqual(manifest.projects,{path:'projects.html',sha256:sha(page),bytes:page.length,automaticCache:false})
  const base=projectDocumentFromDraft(syntheticProjectDraft('rural','city-project-recovery'))
  const doc=editProjectDocument(base,{basePopulation:10000},{title:'Kıyı <em>Test</em>'})
  const facility=sampleFacility(6.5)
  const expected=Buffer.from(exportFacilityProfile(doc,facility))
  const body=serializeProjectJson({current:{doc,facility},past:[{doc:base,facility:null}],future:[]}).trimEnd()
  const copy=Buffer.from('OE-CITY/1\n'+sha(Buffer.from(body))+'\n'+body)
  const click=id=>evaluate('document.getElementById("'+id+'").click()')
  const wait=expr=>until(()=>evaluate(expr),expr)
  const file=async(name,raw)=>{
    const path=join(out,name)
    await writeFile(path,raw,{flag:'wx'})
    const root=(await send('DOM.getDocument')).root.nodeId
    const nodeId=(await send('DOM.querySelector',{nodeId:root,selector:'#vf'})).nodeId
    await send('DOM.setFileInputFiles',{nodeId,files:[path]})
    await click('check')
  }
  const downloadsEqual=async(name,bytes)=>{
    await until(async()=>{
      try{return bytes.equals(await readFile(join(downloads,name)))}catch{return false}
    },'Exact '+name)
  }
  await evaluate('document.querySelector(\'a[href="projects.html#tr"]\').click()')
  await wait('document.readyState==="complete"&&document.documentElement.lang==="tr"&&!!document.getElementById("vf")')
  const start=requests.length
  assert.ok(await evaluate('document.getElementById("preview").hidden&&!document.getElementById("saved").options.length'))
  const corrupt=Buffer.from(copy)
  corrupt[80]^=1
  await file('corrupt.oecity',corrupt)
  await wait('document.getElementById("notice").dataset.code==="bad"&&document.getElementById("preview").hidden')
  await file('sample.oecity',copy)
  await wait('document.getElementById("notice").dataset.code==="ready"')
  assert.ok(await evaluate('document.getElementById("name").textContent.includes("<em>Test</em>")&&!document.querySelector("#name em")'))
  await evaluate('document.getElementById("revision").selectedIndex=1;document.getElementById("revision").dispatchEvent(new Event("change"))')
  const layouts=[]
  for(const language of ['en','tr','de']){
    await evaluate('document.getElementById("vl").value="'+language+'";document.getElementById("vl").dispatchEvent(new Event("change"))')
    for(const width of [320,768,1280]){
      await viewport(width);await wait('innerWidth==='+width)
      const item=await evaluate(`(()=>{
        const r=document.documentElement,els=[...document.querySelectorAll('button,input,select')].filter(x=>x.getClientRects().length)
        return {language:r.lang,width:innerWidth,clientWidth:r.clientWidth,scrollWidth:r.scrollWidth,
          minHeight:Math.min(...els.map(x=>x.getBoundingClientRect().height)),labels:els.filter(x=>x.tagName!=='BUTTON'&&!x.labels.length).length,
          compared:document.querySelector('#facts b').textContent.includes('→'),controls:els.length}
      })()`)
      assert.ok(item.language===language&&item.width===width&&item.clientWidth>0&&item.scrollWidth<=item.clientWidth&&item.minHeight>=44&&!item.labels&&item.compared&&item.controls>=11,JSON.stringify(item))
      const cells=await evaluate('[...document.querySelectorAll("#facts b")].map(x=>x.textContent).slice(12)')
      assert.deepEqual(cells,['— → '+facility.kind+' · '+facility.source,...Object.keys(facility.raw).sort().map(k=>'— → '+facility.raw[k])])
      layouts.push(item)
      if(language==='tr'&&width!==768){
        await evaluate('document.getElementById("preview").scrollIntoView()')
        await screenshot('catalog-projects-'+width+'.png')
      }
    }
  }
  pass('Project page refuses damaged bytes and compares saved inputs in three locales and nine layouts')
  await click('keep')
  await wait('document.getElementById("notice").dataset.code==="ok"&&document.getElementById("keep").disabled')
  assert.equal(requests.length,start)
  await send('Page.reload',{ignoreCache:true})
  await wait('document.readyState==="complete"&&document.getElementById("preview").hidden&&document.getElementById("vl").value==="tr"')
  const reload=requests.length
  await click('refresh')
  await wait('!document.getElementById("open").disabled&&document.getElementById("saved").value==="'+sha(copy)+'"')
  await click('open')
  await wait('!document.getElementById("preview").hidden&&document.getElementById("keep").disabled')
  await click('export');await downloadsEqual('OpenEnviro_City.oecity',copy)
  await click('profile');await downloadsEqual('OpenEnviro_City.oeprofile.json',expected)
  await click('remove');await click('cancel')
  assert.ok(await evaluate('document.getElementById("confirm").hidden&&!document.getElementById("open").disabled'))
  await click('remove');await click('erase')
  await wait('document.getElementById("notice").dataset.code==="gone"&&document.getElementById("open").disabled')
  assert.equal(requests.length,reload)
  assert.equal(requests.filter(x=>x==='studios/projects.html').length,2)
  pass('Explicit browser save survives reload, returns exact recovery and facility files and requires confirmed deletion')
  await click('offline')
  await downloadsEqual('OpenEnviro_Projects.html',page)
  const fileStart=requests.length
  const url=pathToFileURL(join(downloads,'OpenEnviro_Projects.html')).href
  await send('Page.navigate',{url})
  await wait('location.protocol==="file:"&&document.readyState==="complete"&&document.getElementById("links").hidden')
  await file('offline.oecity',copy)
  await wait('document.getElementById("notice").dataset.code==="ready"')
  assert.ok(await evaluate('document.getElementById("identity").textContent.includes("'+sha(copy)+'")&&document.getElementById("facts").textContent.includes("2030")'))
  const prior={...facility,source:'<span>source</span>',raw:{...facility.raw,price:'0.125'}}
  const history=serializeProjectJson({current:{doc,facility},past:[{doc:base,facility:prior}],future:[]}).trimEnd()
  await click('clear')
  await file('history.oecity',Buffer.from('OE-CITY/1\n'+sha(Buffer.from(history))+'\n'+history))
  await wait('document.getElementById("notice").dataset.code==="ready"')
  await evaluate('document.getElementById("revision").selectedIndex=1;document.getElementById("revision").dispatchEvent(new Event("change"))')
  const changed=await evaluate('[...document.querySelectorAll("#facts b")].slice(12).map(x=>x.textContent).filter(x=>x.includes("→"))')
  assert.deepEqual(changed,[prior.kind+' · '+prior.source+' → '+facility.kind+' · '+facility.source,'0.125 → '+facility.raw.price])
  assert.ok(await evaluate('!document.querySelector("#facts span")'))
  const routing={version:1,source:'<em>Batch</em>',kind:'synthetic',priceYear:'2031',days:'365',
    capacity:'80',rate:'20',freight:'0.1',sites:['50','30','20'].map(share=>({
      share,mode:'transfer',days:'365',capacity:'100',km:'5',onward:'2',fee:'0',yield:''}))}
  const routed=serializeProjectJson({current:{doc,facility,routing},past:[{doc:base,facility:null}],future:[]}).trimEnd()
  const suffix='\n'+sha(Buffer.from(routed))+'\n'+routed
  await click('clear')
  await file('wrong-version.oecity',Buffer.from('OE-CITY/1'+suffix))
  await wait('document.getElementById("notice").dataset.code==="bad"&&document.getElementById("preview").hidden')
  await file('routed.oecity',Buffer.from('OE-CITY/2'+suffix))
  await wait('document.getElementById("notice").dataset.code==="ready"')
  await evaluate('document.getElementById("revision").selectedIndex=1;document.getElementById("revision").dispatchEvent(new Event("change"))')
  assert.ok(await evaluate('document.getElementById("facts").textContent.includes("— → synthetic · <em>Batch</em> · A 50% / B 30% / C 20%")&&!document.querySelector("#facts em")'))
  await click('clear')
  Object.assign(routing.sites[0],{mode:'sort',yield:'40'})
  const flow={version:1,kind:'synthetic',gate:'A',source:'Test',speed:'4',hours:'10',availability:'100',
    receiver:'<b>Mill</b>',limit:'6570',purity:'90',distance:'25',fee:'4',target:'0',
    excess:'common',bypass:'common',reject:'common',parts:['60','40'].map((share,i)=>({
      name:'Part '+i,share,water:'20',pick:'80',bio:'50',C:'40',H:'6',N:'1',O:'35',P:'0.5',S:'0.5'}))}
  const packet=(v,f)=>{
    const text=serializeProjectJson({current:{doc,facility,routing,flow:f},past:[{doc:base,facility:null}],future:[]}).trimEnd()
    return Buffer.from('OE-CITY/'+v+'\n'+sha(Buffer.from(text))+'\n'+text)
  }
  for(const [name,bytes] of [['old-header',packet(2,flow)],['extra-field',packet(3,{...flow,price:'10'})]]){
    await file(name+'.oecity',bytes)
    await wait('document.getElementById("notice").dataset.code==="bad"&&document.getElementById("preview").hidden')
    await click('clear')
  }
  await file('line.oecity',packet(3,flow))
  await wait('document.getElementById("notice").dataset.code==="ready"')
  assert.ok(await evaluate('document.getElementById("facts").textContent.includes("synthetic · A → <b>Mill</b>")&&!document.querySelector("#facts b b")'))
  await click('clear')
  const tail={...networkExample(doc.id).tail,receiver:'<i>Receiver</i>',names:flow.parts.map(p=>p.name)}
  const residual=(version,t)=>{
    const before={doc:base,facility:null,routing,flow,tail:{...tail,capacity:'10'}}
    const text=serializeProjectJson({current:{doc,facility,routing,flow,tail:t},past:[before],future:[]}).trimEnd()
    return Buffer.from('OE-CITY/'+version+'\n'+sha(Buffer.from(text))+'\n'+text)
  }
  let rejection=0
  for(const [v,t] of [[3,tail],[4,{...tail,price:'0'}],[4,{...tail,names:tail.names.slice().reverse()}],
      [4,{...tail,water:{...tail.water,area:30}}]]){
    await file('invalid-residual-'+(++rejection)+'.oecity',residual(v,t))
    await wait('document.getElementById("notice").dataset.code==="bad"&&document.getElementById("preview").hidden')
    await click('clear')
  }
  await file('residual.oecity',residual(4,tail))
  await wait('document.getElementById("notice").dataset.code==="ready"')
  await evaluate('document.getElementById("revision").selectedIndex=1;document.getElementById("revision").dispatchEvent(new Event("change"))')
  assert.ok(await evaluate('document.getElementById("facts").textContent.includes("<i>Receiver</i> · 10 t/d · 500000 m³ · 6 m³/d → synthetic · <i>Receiver</i> · 15 t/d")&&!document.querySelector("#facts i")'))
  await click('clear')
  const plant={...compostExample(doc.id).plant,receiver:tail.receiver}
  plant.buyer.name='<em>Pickup</em>'
  function treatment(version,plan){
    const entry={doc,facility,routing,flow,tail}
    const prior={...entry,doc:base,plant:{...plant,buyer:null}}
    const current=plan===null?entry:{...entry,plant:plan}
    const text=serializeProjectJson({current,past:[prior],future:[]}).trimEnd()
    return Buffer.from('OE-CITY/'+version+'\n'+sha(Buffer.from(text))+'\n'+text)
  }
  for(const [v,plan] of [[4,plant],[4,null],[5,{...plant,gate:'B'}],[5,{...plant,receiver:'stale'}],
    [5,{...plant,area:'2100'}],[5,{...plant,buyer:{...plant.buyer,quality:'true'}}]]){
    await file('invalid-compost-'+(++rejection)+'.oecity',treatment(v,plan))
    await wait('document.getElementById("notice").dataset.code==="bad"&&document.getElementById("preview").hidden')
    await click('clear')
  }
  await file('compost.oecity',treatment(5,plant))
  await wait('document.getElementById("notice").dataset.code==="ready"')
  await evaluate('document.getElementById("revision").selectedIndex=1;document.getElementById("revision").dispatchEvent(new Event("change"))')
  assert.ok(await evaluate('document.getElementById("facts").textContent.includes("100 t · — → synthetic · 3000 m² · 100 t · <em>Pickup</em> · 2200 t/a")&&!document.querySelector("#facts em")'))
  await click('clear')
  await file('removed-compost.oecity',treatment(5,null))
  await wait('document.getElementById("notice").dataset.code==="ready"')
  await evaluate('document.getElementById("revision").selectedIndex=1;document.getElementById("revision").dispatchEvent(new Event("change"))')
  assert.ok(await evaluate('document.getElementById("facts").textContent.includes("3000 m² · 100 t · — → —")'))
  assert.equal(requests.length,fileStart)
  pass('Downloaded project viewer opens an explicit recovery file without HTTP requests')
  await send('Page.navigate',{url:catalogUrl})
  await wait('document.readyState==="complete"&&document.title==="Optional engineering studios | OpenEnviro"')
  return {layouts,copySha256:sha(copy),profileSha256:sha(expected),pageSha256:sha(page)}
}
