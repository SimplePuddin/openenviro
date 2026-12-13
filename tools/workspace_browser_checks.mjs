/** Additional real browser acceptance for the presentation-only D01-D03 workspace. */
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'

export const PR35C_BROWSER_CHECK_COUNT=1

export async function verifyWorkspace({cdp,viewport,language,setInput,until,pass,delay}) {
  const click = key => cdp.eval(`(()=>{const a=document.querySelector('[data-oe-nav="${key}"]');if(!a)throw Error('Missing navigation: ${key}');a.click();return true})()`)
  const search = value => setInput('oe-tool-query',value)
  const selected = (key,id) => until(()=>cdp.eval(`document.querySelector('[data-oe-nav="${key}"]')?.getAttribute('aria-current')==='location' && document.activeElement?.id===${JSON.stringify(id)} && location.hash===${JSON.stringify('#'+id)}`),'workspace location and focus '+key)
  const linkCount = () => cdp.eval(`document.querySelectorAll('[data-oe-nav]').length`)
  await viewport(1440)
  await until(()=>cdp.eval(`!!document.querySelector('#engineering-academy.oe-academy')`),'Academy navigation destination')
  const routes = await cdp.eval(`(()=>[...document.querySelectorAll('[data-oe-nav]')].map(a=>({id:a.dataset.oeNav,href:a.getAttribute('href'),count:document.querySelectorAll('[id="'+a.hash.slice(1)+'"]').length,visible:!!document.getElementById(a.hash.slice(1))?.getClientRects().length})))()`)
  assert.equal(routes.length,15);assert.equal(new Set(routes.map(r=>r.href)).size,15);assert.ok(routes.every(r=>r.count===1&&r.visible),JSON.stringify(routes))
  pass('Fifteen workspace destinations exist exactly once and are reachable')
  for(const [lang,label] of [['en','Decision studios (online)'],['tr','Karar stüdyoları (çevrimiçi)'],['de','Entscheidungsstudios (online)']]) {
    await language(lang)
    const link=await cdp.eval(`(()=>{const a=document.querySelector('[data-oe-studios-link]');return a&&{label:a.querySelector('span').textContent,href:a.href,target:a.target,rel:a.rel,height:a.getBoundingClientRect().height}})()`)
    assert.ok(link&&link.label===label&&new URL(link.href).origin===new URL(await cdp.eval('location.href')).origin&&new URL(link.href).pathname.endsWith('/studios/')&&link.target==='_blank'&&link.rel==='noopener noreferrer'&&link.height>=44,JSON.stringify(link))
  }
  pass('Localized online decision studio discovery opens a separate tab without changing project state')
  await language('tr');await search('nufus');await until(async()=>await linkCount()===1,'Turkish diacritic-insensitive navigation')
  assert.equal(await cdp.eval(`document.querySelector('[data-oe-nav]')?.dataset.oeNav`),'population')
  await language('de');await search('deponie');await until(async()=>await linkCount()===1,'German navigation search')
  assert.equal(await cdp.eval(`document.querySelector('[data-oe-nav]')?.dataset.oeNav`),'landfill')
  await search('zzzz-no-tool');await until(async()=>await linkCount()===0,'empty navigation search')
  await cdp.eval(`document.querySelector('.oe-search-field button').click();true`);await until(async()=>await linkCount()===15,'clear search')
  await language('en');await search('compost');await until(async()=>await linkCount()===1,'single search result')
  await cdp.eval(`document.getElementById('oe-tool-query').focus();true`)
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13})
  await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13})
  await selected('compost','compost-lab');pass('Localized search, empty state, clear action and Enter navigation')
  await setInput('waste-rate','1.25');await until(()=>cdp.eval(`document.getElementById('waste-rate').value==='1.25'`),'independent draft entry')
  await click('population');await selected('population','population-lab')
  await click('waste');await selected('waste','waste-lab')
  assert.equal(await cdp.eval(`document.getElementById('waste-rate').value`),'1.25')
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('#city-scenario button')].find(b=>b.textContent.trim()==='Connected City');if(!b)throw Error('Missing connected toggle');b.click();return true})()`)
  await until(()=>cdp.eval(`document.querySelector('[data-oe-nav="population"]').getAttribute('href')==='#city-population-lab' && document.querySelector('[data-oe-nav="waste"]').getAttribute('href')==='#city-waste-lab'`),'connected nav targets')
  await click('population');await selected('population','city-population-lab')
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('#city-scenario button')].find(b=>b.textContent.trim()==='Independent Labs');if(!b)throw Error('Missing independent toggle');b.click();return true})()`)
  await until(()=>cdp.eval(`document.querySelector('[data-oe-nav="waste"]').getAttribute('href')==='#waste-lab' && document.getElementById('waste-rate').getClientRects().length>0`),'independent nav targets')
  assert.equal(await cdp.eval(`document.getElementById('waste-rate').value`),'1.25');await setInput('waste-rate','1.1')
  pass('Mode-aware links, focus and independent input preservation')
  // A mobile menu must not be merely offscreen: hidden navigation is absent from layout/focus order.
  for(const width of [320,390,768]) {
    await viewport(width);await delay(100)
    assert.equal(await cdp.eval(`getComputedStyle(document.getElementById('oe-workspace-nav-body')).display`),'none')
    await cdp.eval(`document.querySelector('.oe-menu-toggle').click();true`)
    await until(()=>cdp.eval(`document.querySelector('.oe-menu-toggle').getAttribute('aria-expanded')==='true' && getComputedStyle(document.getElementById('oe-workspace-nav-body')).display!=='none'`),'mobile menu expands')
    const m=await cdp.eval(`(()=>{const a=document.querySelector('[data-oe-nav="population"]');return {height:a.getBoundingClientRect().height,width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}})()`)
    assert.ok(m.height>=44&&m.scroll<=m.width+2,JSON.stringify(m))
    await cdp.eval(`document.getElementById('oe-tool-query').focus();true`)
    await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27})
    await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27})
    await until(()=>cdp.eval(`document.activeElement===document.querySelector('.oe-menu-toggle')&&document.querySelector('.oe-menu-toggle').getAttribute('aria-expanded')==='false'`),'Escape closes menu and restores focus')
    await cdp.eval(`document.querySelector('.oe-menu-toggle').click();true`);await click('overview');await selected('overview','city-dashboard')
    assert.equal(await cdp.eval(`getComputedStyle(document.getElementById('oe-workspace-nav-body')).display`),'none')
    const sticky=await cdp.eval(`document.querySelector('.oe-menu-toggle').getBoundingClientRect().top`);assert.ok(sticky>=0&&sticky<=20,`Mobile jump menu is not visible: ${sticky}`)
  }
  pass('Mobile menu disclosure, Escape, focus return, navigation and 44px targets')
  for(const lang of ['en','tr','de']) {
    await language(lang)
    for(const width of [320,360,768,1280,1440]) {
      await viewport(width);await delay(100)
      const s=await cdp.eval(`(()=>{const e=document.documentElement,w=e.clientWidth;return {w,scroll:e.scrollWidth,sidebar:document.querySelector('.oe-workspace-sidebar').getBoundingClientRect().width,main:document.querySelector('.oe-workspace-main').getBoundingClientRect().width}})()`)
      assert.ok(s.scroll<=s.w+2&&s.sidebar<=s.w&&s.main<=s.w,`${lang}/${width}: ${JSON.stringify(s)}`)
    }
  }
  pass('No page horizontal overflow at five widths in all three languages')
  await language('en');await viewport(1280)
  const root=process.env.OPENENVIRO_DESIGN_SCREENSHOTS
  if(root){
    // Installer supplies a fresh, external evidence directory; no tracked source receives screenshots.
    const dir=resolve(root);await mkdir(dir,{recursive:true})
    for(const [lang,width,label] of [['en',1440,'desktop-en'],['tr',390,'mobile-tr'],['de',768,'tablet-de']]){
      await language(lang);await viewport(width);await cdp.eval(`window.scrollTo(0,0);true`);await delay(200)
      const image=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,label+'.png'),Buffer.from(image.data,'base64'))
    }
    await language('en');await viewport(1440);await cdp.eval(`document.getElementById('city-dashboard').scrollIntoView({block:'start'});true`);await delay(200)
    let image=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,'desktop-dashboard.png'),Buffer.from(image.data,'base64'))
    await language('tr');await viewport(390);await cdp.eval(`window.scrollTo(0,0);document.querySelector('.oe-menu-toggle').click();true`);await delay(150)
    image=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,'mobile-menu-tr.png'),Buffer.from(image.data,'base64'))
    await cdp.eval(`document.querySelector('.oe-menu-toggle').click();true`);await language('en');await viewport(1280)
    console.log('WORKSPACE SCREENSHOTS:',dir)
  }
  pass('Workspace visual evidence and production controls ready')
}
