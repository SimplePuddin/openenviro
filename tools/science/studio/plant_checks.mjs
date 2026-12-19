/** Continue in the same isolated Chromium session, using its actual V4 download. */
import assert from 'node:assert/strict'
import {join} from 'node:path'

function checkHistory(bytes,hash){
  const lines=bytes.toString('utf8').split('\n')
  assert.equal(lines.length,3)
  const [magic,sum,body]=lines
  assert.equal(magic,'OE-CITY/5')
  assert.equal(sum,hash(Buffer.from(body)))
  const {current,past,future}=JSON.parse(body)
  const parent=past.at(-1)
  assert.equal(parent.doc.revision,23)
  assert.ok(!Object.hasOwn(parent,'plant'))
  assert.equal(current.doc.revision,26)
  assert.deepEqual(current.tail,parent.tail)
  assert.equal(current.plant.receiver,current.tail.receiver)
  assert.equal(current.plant.land,'3000')
  assert.equal(current.plant.buyer.quality,true)
  assert.equal(future.length,1)
  assert.equal(future[0].doc.revision,25)
  assert.deepEqual(future[0].plant,{...current.plant,land:'0'})
}

function annualRows(bytes,recovery){
  const lines=bytes.toString('utf8').split('\r\n')
  assert.equal(lines.pop(),'')
  const header=lines.shift().split(',')
  assert.deepEqual(header.slice(0,2),['year','gate'])
  assert.deepEqual(header.slice(-3),['revision','price_year','recovery_sha256'])
  assert.equal(lines.length,20)
  return lines.map((line,i)=>{
    const cells=line.split(',')
    assert.equal(cells.length,header.length)
    assert.deepEqual(cells.slice(0,2),[String(2031+i),'A'])
    assert.deepEqual(cells.slice(-3),['26','2031',recovery])
    return Object.fromEntries(header.map((name,j)=>[name,cells[j]]))
  })
}

// The fixture produces 2,362.5 t after screening every year. Only the first year
// has empty storage. From 2046, disposal space is exhausted and prices stop.
function checkBalances(process,market){
  for(const [i,p] of process.entries()){
    const m=market[i]
    assert.deepEqual([p.accepted_wet_t,p.apparent_dry_loss_t,p.removed_water_t,p.added_water_t,
      p.gross_wet_t,p.screen_reject_t,p.product_wet_t],['4500','675','1200','0','2625','262.5','2362.5'])
    assert.deepEqual([m.opening_t,m.sold_t,m.closing_t,m.overflow_t,m.returned_t,m.sale],
      [i?'100':'0','2200','100',i?'162.5':'62.5',i?'425':'325','limit'])
    const priced=[m.status,m.network_eur,m.net_eur,m.change_eur]
    if(i>=15)assert.deepEqual(priced,['full','','',''])
    else if(i)assert.deepEqual(priced,['ok','1036525','992525','-34650'])
    else assert.deepEqual(priced,['ok','1034325','990325','-36850'])
  }
}

export async function checkPlant({go,ready,input,evaljs,pass,screenshot,viewport,choose,downloads,hash,download,send}){
  const field=k=>"document.getElementById('plant-"+k+"')"
  const set=(k,x)=>input('plant-'+k,x)
  const code=k=>evaljs(field('value-'+k)+'.dataset.code')
  const recent=()=>evaljs(`[...document.querySelectorAll('[id^="city-recent-"]')].map(x=>x.textContent)`)
  const noExports=async()=>assert.ok(await evaljs(
    "!document.querySelector('#city-plant-file,#city-plant-report,#city-plant-process,#city-plant-market,#city-plant-no-buyer')"))
  const amounts=async expected=>{
    const actual=await evaljs(`Object.fromEntries(${JSON.stringify(Object.keys(expected))}.map(k=>{
      const x=document.getElementById('plant-value-'+k)
      return [k,x.textContent.trim().split(/\\s+/)[0]]
    }))`)
    assert.deepEqual(actual,expected)
  }
  const approvedValues=async()=>{
    assert.equal(await code('status'),'ok')
    assert.equal(await code('sale'),'limit')
    await amounts({feed:'4,500',loss:'675',removed:'1,200',gross:'2,625',screen:'262.5',product:'2,362.5',
      activeCount:'3',curingCount:'1',area:'2,100',hourly:'1,678.9949',kwh:'2,417.7527',budget:'90,000',
      sold:'2,200',closing:'100',overflow:'62.5',returned:'325',common:'23,565',firstOverflow:'2031',
      firstReserve:'2044',firstFull:'2046',baseline:'1,027,175',total:'1,034,325',net:'990,325',delta:'-36,850'})
  }
  const pressSpace=async id=>{
    // Let the view's heading receive focus first, then use the browser keyboard.
    assert.ok(await evaljs(`new Promise(done=>requestAnimationFrame(()=>{
      const target=document.getElementById('${id}')
      target.focus()
      done(document.activeElement===target)
    }))`))
    for(const type of ['keyDown','keyUp']){
      await send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32})
    }
  }
  const invalid=async(k,x,corrected)=>{
    await set(k,x)
    await evaljs(field(k)+".closest('details').open=false")
    await go('plant-preview','plant',field(k)+".getAttribute('aria-invalid')==='true'")
    assert.ok(await evaljs(`document.activeElement===${field(k)}&&${field(k)}.closest('details').open&&
      !!${field(k+'-hint')}.textContent&&!!document.querySelector('#city-message[role=alert]')`))
    await set(k,corrected)
    assert.ok(await evaljs("!"+field(k)+".hasAttribute('aria-invalid')"))
  }

  await choose('city-copy-file',join(downloads,'OpenEnviro_Residual.oecity'))
  await go('restore','preview')
  assert.ok(await evaljs("!document.getElementById('plant-result')"))
  await go('approve','project')
  await pressSpace('city-plant')
  await ready('plant')
  assert.ok(await evaljs(`[...document.querySelectorAll('#plant-editor input,#plant-editor select')].every(e=>e.value==='')&&
    !!document.getElementById('plant-loss')&&!document.getElementById('plant-buyer-name')`))
  await go('plant-demo','plant')
  await invalid('moisture','100','40')
  await invalid('top','5','2')
  await invalid('buyer-end','2030','2050')
  pass('Keyboard opens a blank compost editor and invalid moisture, windrow geometry and buyer dates focus the offending field')

  await set('density','0,5')
  await set('buyer-capacity','2200,0')
  await pressSpace('plant-buyer-quality')
  await go('plant-back','project')
  assert.ok(await evaljs("!document.getElementById('plant-result')"))
  await go('plant','plant')
  await go('plant-mode','plant')
  const plantLayout=[],plantResults=[]
  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const r=await evaljs(`(()=>{
        const d=document.documentElement,p=document.getElementById('plant-editor')
        const items=[...p.querySelectorAll('input,select')]
        const targets=items.map(e=>e.type==='checkbox'?e.labels[0]:e)
        if(p.querySelector('#plant-density').value!=='0,5'||p.querySelector('#plant-buyer-capacity').value!=='2200,0'||
           p.querySelector('#plant-buyer-quality').checked)throw Error('Compost draft changed')
        return {language:d.lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
          controls:items.length,minHeight:Math.min(...targets.map(e=>e.getBoundingClientRect().height)),
          labels:items.filter(e=>!e.labels?.[0]?.textContent.trim()).length}
      })()`)
      assert.ok(r.language===language&&r.width===width&&r.scrollWidth<=r.clientWidth&&
        r.controls===33&&r.minHeight>=44&&r.labels===0,JSON.stringify(r))
      plantLayout.push(r)
      if(language==='en'&&width===1280){
        await evaljs(field('editor')+'.scrollIntoView()')
        await screenshot('plant-editor.png')
      }
    }
  }
  await input('lang','en')
  pass('Compost and buyer inputs retain labels, decimal commas and quality choice in nine layouts')

  await go('plant-toggle','plant',"!document.getElementById('plant-buyer-name')")
  await go('plant-preview','preview')
  assert.equal(await code('sale'),'none')
  await amounts({sold:'0',revenue:'0',closing:'100',overflow:'2,262.5',returned:'2,525',net:'1,082,725'})
  await noExports()
  await go('cancel','plant')
  await go('plant-toggle','plant',"!!document.getElementById('plant-buyer-name')")
  assert.equal(await evaljs(field('buyer-capacity')+'.value'),'2200,0')
  await set('outlet','unresolved')
  await go('plant-preview','preview')
  assert.equal(await code('sale'),'quality')
  assert.equal(await code('status'),'unresolved')
  await amounts({sold:'0',returned:'0',open:'2,525',firstUncertain:'2031',total:'—',net:'—'})
  await noExports()
  await go('cancel','plant')
  assert.equal(await evaljs(field('outlet')+'.value'),'unresolved')
  pass('Removing a buyer or failing the quality requirement prevents sales and unresolved returns block pricing')

  await set('outlet','common')
  await set('density','0.5')
  await set('buyer-capacity','2200')
  await pressSpace('plant-buyer-quality')
  await go('plant-preview','preview')
  await approvedValues()
  await noExports()
  await go('approve','project')
  await approvedValues()
  assert.ok(await evaljs(`!!document.getElementById('plant-privacy').textContent&&['file','report'].every(
    id=>document.getElementById('city-plant-'+id).getAttribute('aria-describedby')==='plant-privacy')`))
  pass('Approved conversion closes wet mass and stock and charges returned material once against the residual baseline')

  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const r=await evaljs(`(()=>{
        const d=document.documentElement,p=document.getElementById('plant-result')
        for(const x of p.querySelectorAll('details'))x.open=true
        const bodies=[...p.querySelectorAll('tbody')],range=document.createRange()
        const regions=p.querySelectorAll('[role=region][tabindex="0"][aria-label]')
        for(const region of regions){
          region.focus({preventScroll:true})
          if(document.activeElement!==region||!region.getAttribute('aria-label').trim()||
            region.querySelectorAll('tbody').length!==1)throw Error('Compost table not keyboard accessible')
        }
        for(const body of bodies)for(const row of body.rows){
          const cell=row.cells[0]
          range.selectNodeContents(cell)
          if(cell.textContent!==String(2031+row.sectionRowIndex)||range.getClientRects().length!==1)
            throw Error('Annual compost year missing or split: '+d.lang+' '+innerWidth+' '+cell.textContent)
        }
        p.scrollIntoView()
        return {language:d.lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
          rows:bodies.map(t=>t.rows.length),regions:regions.length}
      })()`)
      assert.ok(r.language===language&&r.width===width&&r.scrollWidth<=r.clientWidth&&r.regions===r.rows.length,JSON.stringify(r))
      assert.deepEqual(r.rows,[20,20,20,20,20,20,20])
      await amounts({product:language==='en'?'2,362.5':'2.362,5'})
      plantResults.push(r)
      if(language==='tr'&&width===320)await screenshot('plant-mobile-tr.png')
      if(language==='tr'&&width===1280)await screenshot('plant-results-tr.png')
    }
  }
  await input('lang','en')
  pass('All compost ledgers expose twenty years in labelled keyboard regions across nine layouts')

  const revision=()=>evaljs("document.querySelector('#cityDesk .desk-step').textContent")
  const beforePreview=await revision()
  assert.match(beforePreview,/\br24\b/)
  await go('plant-no-buyer','preview')
  const warning=await evaljs("document.getElementById('plant-no-buyer-warning').innerText")
  assert.match(warning,/990,325 → 1,082,725/)
  assert.equal(await code('sale'),'none')
  assert.equal(await code('status'),'ok')
  await amounts({product:'2,362.5',sold:'0',revenue:'0',closing:'100',returned:'2,525',
    net:'1,082,725',firstReserve:'2043',firstFull:'2045'})
  await noExports()
  await go('cancel','project')
  assert.equal(await revision(),beforePreview)
  await approvedValues()
  pass('Previewing a scenario without a buyer removes sales and cancellation keeps the approved revision')

  await go('tail-drop','project',"!!document.querySelector('#city-message[role=alert]')")
  assert.match(await evaljs("document.getElementById('city-message').textContent"),/compost/)
  await approvedValues()
  await go('plant','plant')
  await set('land','0')
  await go('plant-preview','preview')
  assert.equal(await code('status'),'over')
  await amounts({landMargin:'-2,100',firstLimit:'2031',product:'2,362.5',total:'—',net:'—',delta:'—'})
  await noExports()
  await go('approve','project')
  assert.equal(await code('status'),'over')
  await amounts({landMargin:'-2,100',net:'—'})
  await evaljs(field('result')+'.scrollIntoView()')
  await screenshot('plant-blocked.png')
  await go('undo','project',"!document.getElementById('city-redo').disabled")
  await approvedValues()
  pass('Insufficient land withholds net cost and undo restores the approved plant and buyer')

  const card=await download('plant-file','OpenEnviro_Compost.oecity')
  checkHistory(card,hash)
  const process=await download('plant-process','OpenEnviro_Compost_Process.csv')
  const market=await download('plant-market','OpenEnviro_Compost_Market.csv')
  const recovery=hash(card)
  checkBalances(annualRows(process,recovery),annualRows(market,recovery))
  pass('Both compost CSVs bind every year to the V5 recovery copy, revision and price year')

  assert.equal(await evaljs('document.documentElement.lang'),'en')
  const report=await download('plant-report','OpenEnviro_Compost.zip')
  assert.equal(report.readUInt32LE(0),0x04034b50)
  const end=report.lastIndexOf(Buffer.from('PK\x05\x06'))
  assert.ok(end>0&&report.length===end+22+report.readUInt16LE(end+20))
  assert.equal(report.readUInt16LE(end+10),11)
  const plantFiles=[recovery,hash(process),hash(market),hash(report)]
  pass('The approved compost report downloads as a complete ZIP archive')

  // The V4 restore filled the eighth session slot. Reopen the bytes for review,
  // cancel without allocating a ninth copy, then exercise the approved history.
  await go('home','home')
  const copies=await recent()
  assert.ok(copies.length)
  await choose('city-copy-file',join(downloads,'OpenEnviro_Compost.oecity'))
  await go('restore','preview')
  assert.ok((await evaljs("document.getElementById('cityDesk').textContent")).includes(recovery))
  await approvedValues()
  await noExports()
  await go('cancel','home')
  assert.deepEqual(await recent(),copies)
  pass('Reopening the downloaded V5 copy restores the approved balances before a decision to save')

  await go('recent-0','project')
  await go('redo','project',"document.getElementById('city-redo').disabled")
  assert.equal(await code('status'),'over')
  await amounts({landMargin:'-2,100',net:'—'})
  await go('undo','project')
  await approvedValues()
  await go('plant-drop','preview')
  await go('approve','project')
  assert.ok(await evaljs("!document.getElementById('plant-result')&&!!document.getElementById('tail-result')"))
  assert.match(await evaljs("document.getElementById('tail-value-accepted').textContent"),/^4,500\b/)
  assert.match(await evaljs("document.getElementById('tail-value-total').textContent"),/^1,027,175\b/)
  await go('undo','project')
  await approvedValues()
  pass('Redo repeats the land constraint and reversible compost removal preserves the residual plan')

  await go('home','home')
  const before=await recent()
  await go('compost-example','preview')
  await approvedValues()
  await noExports()
  await go('cancel','home')
  assert.deepEqual(await recent(),before)
  pass('The synthetic compost example previews the same balances and cancellation preserves session copies')
  return {plantLayout,plantResults,plantFiles}
}
