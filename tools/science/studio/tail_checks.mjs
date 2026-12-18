/** Exercise actual revision histories and downloaded bytes in the same Chromium session. */
import assert from 'node:assert/strict'
import {join} from 'node:path'

export async function checkTail({go,ready,input,evaljs,pass,screenshot,viewport,choose,downloads,hash,download,send}){
  const field=k=>"document.getElementById('tail-"+k+"')"
  const set=(k,x)=>input('tail-'+k,x)
  const value=k=>evaljs(field('value-'+k)+'.textContent.trim()')
  const code=k=>evaljs(field('value-'+k)+'.dataset.code')
  const invalid=async(k,x)=>{
    await set(k,x)
    await go('tail-preview','tail',field(k)+".getAttribute('aria-invalid')==='true'")
    assert.ok(await evaljs("document.activeElement==="+field(k)+"&&!!document.querySelector('#city-message[role=alert]')"))
  }
  const restore=async name=>{
    await go('home','home')
    await choose('city-copy-file',join(downloads,name))
    await go('restore','preview')
  }
  const pressSpace=async id=>{
    // Let the active view finish setting its page heading focus first.
    assert.ok(await evaljs(`new Promise(done=>requestAnimationFrame(()=>{
      const target=document.getElementById('${id}')
      target.focus()
      done(document.activeElement===target)
    }))`))
    for(const type of ['keyDown','keyUp']){
      await send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32})
    }
  }

  await restore('OpenEnviro_Flow.oecity')
  await go('approve','project')
  await pressSpace('city-tail')
  await ready('tail')
  assert.equal(await evaljs(field('capacity')+'.value'),'')
  assert.equal(await evaljs(field('source')+'.value'),'')
  await go('tail-demo','tail')
  await invalid('moisture','101')
  await set('moisture','60')
  await invalid('maxCN','9')
  await set('maxCN','30')
  await invalid('water-recovery','100.000001')
  await set('water-recovery','80')
  await set('capacity','15,0')
  await go('tail-back','project')
  assert.ok(await evaljs("!document.getElementById('tail-result')"))
  await go('tail','tail')
  await go('tail-mode','tail')
  pass('Keyboard opens an empty residual editor and invalid moisture, C/N and treatment fractions focus the source field')

  const tailLayout=[],tailResults=[]
  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const r=await evaljs(`(()=>{
        const d=document.documentElement
        const items=[...document.querySelectorAll('#cityDesk input,#cityDesk select')]
        const heights=items.map(e=>e.type==='checkbox'?e.labels[0].getBoundingClientRect().height:e.getBoundingClientRect().height)
        return {language:d.lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
          controls:items.length,minHeight:Math.min(...heights),labels:items.filter(e=>!e.labels?.length).length}
      })()`)
      assert.ok(r.language===language&&r.width===width&&r.scrollWidth<=r.clientWidth&&
        r.controls>=42&&r.minHeight>=44&&!r.labels,JSON.stringify(r))
      assert.equal(await evaljs(field('capacity')+'.value'),'15,0')
      assert.ok(await evaljs("!document.getElementById('tail-allowed-0').checked&&document.getElementById('tail-allowed-1').checked"))
      tailLayout.push(r)
      if(language==='en'&&width===1280){
        await evaljs("document.getElementById('tail-editor').scrollIntoView()")
        await screenshot('tail-editor.png')
      }
    }
  }
  await input('lang','en')
  pass('Residual draft preserves decimal commas, eligible components and labelled water inputs in nine layouts')

  await pressSpace('tail-allowed-1')
  await go('tail-preview','tail',field('allowed-0')+".getAttribute('aria-invalid')==='true'")
  assert.ok(await evaljs("document.activeElement==="+field('allowed-0')))
  await pressSpace('tail-allowed-1')
  await go('tail-toggle','tail',"!document.getElementById('tail-water-recovery')")
  await go('tail-preview','preview')
  assert.ok(await evaljs("!document.getElementById('tail-water-result')"))
  assert.match(await value('total'),/^1,027,175\b/)
  await go('cancel','tail')
  await go('tail-toggle','tail',"!!document.getElementById('tail-water-recovery')")
  assert.equal(await evaljs(field('water-recovery')+'.value'),'80')
  await set('capacity','15')
  await set('maxCN','14')
  await set('spill','unresolved')
  await go('tail-preview','preview')
  assert.equal(await code('reason'),'quality')
  assert.equal(await code('status'),'unresolved')
  assert.match(await value('unresolved'),/^5,986\b/)
  assert.doesNotMatch(await value('total'),/\d/)
  assert.ok(await evaljs("!document.querySelector('#city-tail-file,#city-tail-years,#city-tail-ledger,#city-tail-water,#city-tail-report')"))
  await go('cancel','tail')
  assert.equal(await evaljs(field('maxCN')+'.value'),'14')
  assert.equal(await evaljs(field('spill')+'.value'),'unresolved')
  pass('A quality refusal leaves the requested organic mass unassigned and blocks cost until the user revises the draft')

  await set('maxCN','30')
  await set('spill','common')
  await go('tail-preview','preview')
  assert.equal(await code('reason'),'limit')
  assert.match(await value('accepted'),/^4,500\b/)
  assert.match(await value('bypass'),/^1,486\b/)
  await go('approve','project')
  assert.equal(await code('status'),'ok')
  assert.match(await value('requested'),/^5,986\b/)
  assert.match(await value('common'),/^23,240\b/)
  assert.match(await value('remaining'),/^468,045\b/)
  assert.match(await value('total'),/^1,027,175\b/)
  assert.equal(await value('firstReserve'),'2045')
  assert.equal(await value('firstFull'),'2046')
  assert.match(await value('water-bypass'),/^675\b/)
  assert.match(await value('water-total'),/^5,940\b/)
  pass('Approval separates receiver and water costs and distinguishes reserve failure from airspace exhaustion')

  for(const language of ['en','tr','de']){
    await input('lang',language)
    for(const width of [320,768,1280]){
      await viewport(width)
      const r=await evaljs(`(()=>{
        const d=document.documentElement,p=document.getElementById('tail-result')
        for(const x of p.querySelectorAll('details'))x.open=true
        p.scrollIntoView()
        const bodies=[...p.querySelectorAll('tbody')],range=document.createRange()
        for(const body of bodies.slice(2))for(const row of body.rows){
          const cell=row.cells[0]
          range.selectNodeContents(cell)
          if(cell.textContent!==String(2031+row.sectionRowIndex)||range.getClientRects().length!==1)
            throw Error('Annual ledger year missing or split across lines: '+d.lang+' '+innerWidth+' '+cell.textContent)
        }
        return {language:d.lang,width:innerWidth,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
          rows:bodies.map(t=>t.rows.length),
          regions:p.querySelectorAll('[role=region][tabindex="0"][aria-label]').length}
      })()`)
      assert.ok(r.language===language&&r.width===width&&r.scrollWidth<=r.clientWidth&&r.regions===5,JSON.stringify(r))
      assert.deepEqual(r.rows,[2,12,20,20,20])
      tailResults.push(r)
      if(language==='tr'&&width===320)await screenshot('tail-mobile-tr.png')
      if(language==='tr'&&width===1280)await screenshot('tail-results-tr.png')
      if(language==='en'&&width===1280){
        await evaljs("document.getElementById('tail-water-result').scrollIntoView()")
        await screenshot('tail-water.png')
      }
    }
  }
  await input('lang','en')
  pass('Material, network, airspace and water ledgers have labelled keyboard regions in all nine layouts')

  await go('tail','tail')
  await set('capacity','0')
  await go('tail-preview','preview')
  assert.match(await value('accepted'),/^0\b/)
  assert.match(await value('bypass'),/^5,986\b/)
  await go('approve','project')
  assert.match(await value('common'),/^27,740\b/)
  assert.match(await value('total'),/^1,038,425\b/)
  await go('undo','project',"!document.getElementById('city-redo').disabled")
  assert.match(await value('accepted'),/^4,500\b/)
  assert.match(await value('common'),/^23,240\b/)
  pass('Zero receiving capacity restores the original disposal cost and undo recovers the accepted mix')

  const tailFiles=[]
  for(const [id,suffix,n] of [['file','.oecity',0],['years','_Years.csv',20],['ledger','_Ledger.csv',100],['water','_Water.csv',20]]){
    const b=await download('tail-'+id,'OpenEnviro_Residual'+suffix)
    if(n){
      const lines=b.toString('ascii').split('\r\n')
      assert.equal(lines.pop(),'')
      assert.equal(lines.length,n+1)
      assert.ok(lines.slice(1).every(line=>line.endsWith(',23,2031,'+tailFiles[0])))
    }else{
      const [magic,sum,body]=b.toString('utf8').split('\n')
      assert.equal(magic,'OE-CITY/4')
      assert.equal(sum,hash(Buffer.from(body)))
      const {current,future}=JSON.parse(body)
      assert.equal(current.doc.revision,23)
      assert.equal(current.tail.capacity,'15')
      assert.equal(future.length,1)
      assert.equal(future[0].tail.capacity,'0')
    }
    tailFiles.push(hash(b))
  }
  pass('All three downloaded residual tables bind every row to the approved V4 history, revision and price year')

  assert.equal(await evaljs('document.documentElement.lang'),'en')
  const report=await download('tail-report','OpenEnviro_Residual.zip')
  assert.equal(report.readUInt32LE(0),0x04034b50)
  const end=report.lastIndexOf(Buffer.from('PK\x05\x06'))
  assert.ok(end>0&&report.length===end+22+report.readUInt16LE(end+20))
  assert.equal(report.readUInt16LE(end+10),6)
  tailFiles.push(hash(report))
  pass('The approved residual report downloads as a complete ZIP archive')

  await restore('OpenEnviro_Residual.oecity')
  assert.match(await value('total'),/^1,027,175\b/)
  await go('approve','project')
  await go('redo','project')
  assert.match(await value('bypass'),/^5,986\b/)
  await go('tail-drop','preview')
  await go('approve','project')
  assert.ok(await evaljs("!document.getElementById('tail-result')&&!!document.getElementById('flow-result')"))
  await go('undo','project')
  assert.match(await value('bypass'),/^5,986\b/)
  assert.match(await value('water-bypass'),/^675\b/)
  pass('Reopening the V4 copy reproduces the future plan and reversible removal preserves the sorting line')

  await go('home','home')
  const recent=()=>evaljs(`[...document.querySelectorAll('[id^="city-recent-"]')].map(x=>x.textContent)`)
  const copies=await recent()
  assert.ok(copies.length)
  await go('network-example','preview')
  assert.equal(await code('status'),'ok')
  assert.match(await value('accepted'),/^4,500\b/)
  assert.match(await value('common'),/^23,240\b/)
  assert.match(await value('total'),/^1,027,175\b/)
  assert.match(await value('water-total'),/^5,940\b/)
  assert.equal(await value('firstFull'),'2046')
  assert.ok(await evaljs("!document.getElementById('city-tail-file')"))
  await go('cancel','home')
  assert.deepEqual(await recent(),copies)
  pass('The 100 t/day example previews the same balances and cancellation leaves session copies unchanged')
  return {tailLayout,tailResults,tailFiles}
}
