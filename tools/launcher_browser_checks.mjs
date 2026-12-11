/** D17-D18: real browser keyboard launcher, localized guide and safe navigation. */
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {inspectAX} from './product_audit.mjs'
const lit=JSON.stringify
const expectedTargets=['overview','scenario','library','population','waste','composition','fleet','compost','landfill','gas','mrf','ad','wte','water','academy']
const targets=cdp=>cdp.eval(`[...document.querySelectorAll('[data-oe-launch-target]')].map(e=>e.dataset.oeLaunchTarget)`)
const click=(cdp,s)=>cdp.eval(`(()=>{const e=document.querySelector(${lit(s)});if(!e)throw Error('Missing launcher test target '+${lit(s)});e.click();return true})()`)
const select=(cdp,id,value)=>cdp.eval(`(()=>{const e=document.getElementById(${lit(id)});e.value=${lit(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
const key=async(cdp,key,code,n,modifiers=0)=>{for(const type of ['keyDown','keyUp'])await cdp.send('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:n,nativeVirtualKeyCode:n,modifiers})}
const opened=(cdp,until)=>until(()=>cdp.eval(`document.querySelector('#oe-launcher:modal')&&document.activeElement?.id==='oe-launch-query'`),'native launcher modal and search focus')
const open=async(cdp,until)=>{await click(cdp,'[data-oe-launcher-open]');await opened(cdp,until)}
const closed=(cdp,until)=>until(()=>cdp.eval(`!document.getElementById('oe-launcher').open`),'launcher closed')
const search=async(cdp,setInput,until,value,count)=>{await setInput('oe-launch-query',value);await until(()=>cdp.eval(`document.getElementById('oe-launch-query').value===${lit(value)}&&document.querySelectorAll('[data-oe-launch-target]').length===${count}`),'launcher search '+value)}
const modelMode=(cdp,value)=>cdp.eval(`(()=>{const b=[...document.querySelectorAll('#city-scenario .lab-actions button')].find(x=>x.textContent.trim()===${lit(value)});if(!b)throw Error('Missing model mode');b.click();return true})()`)
const route=(cdp,until,hash)=>until(()=>cdp.eval(`location.hash===${lit(hash)}&&document.getElementById(${lit(hash.slice(1))})?.getClientRects().length>0&&document.activeElement?.id===${lit(hash.slice(1))}`),'launcher navigation '+hash)
async function screenshot(cdp,dir,name){const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,name),Buffer.from(shot.data,'base64'))}
export async function verifyLauncher({cdp,viewport,language,setInput,until,pass,delay}) {
 await language('en');await viewport(1440);await click(cdp,'[data-oe-view="all"]')
 await cdp.eval(`document.querySelector('[data-oe-launcher-open]').focus();true`)
 await key(cdp,'k','KeyK',75,2);await opened(cdp,until)
 assert.deepEqual(await targets(cdp),expectedTargets)
 await cdp.eval(`document.getElementById('waste-rate').focus();true`)
 assert.ok(await cdp.eval(`document.getElementById('oe-launcher').contains(document.activeElement)`),'native modal failed to protect background')
 await key(cdp,'Escape','Escape',27);await closed(cdp,until)
 await until(()=>cdp.eval(`document.activeElement===document.querySelector('[data-oe-launcher-open]')`),'Escape restores launcher trigger focus')
 await cdp.eval(`document.getElementById('waste-rate').focus();true`);await key(cdp,'k','KeyK',75,2);assert.equal(await cdp.eval(`document.getElementById('oe-launcher').open`),false)
 assert.equal(await cdp.eval(`document.activeElement.id`),'waste-rate')
 pass('Global shortcut opens native modal, protects background, restores Escape focus and does not steal editing keys')
 await open(cdp,until);await key(cdp,'ArrowUp','ArrowUp',38);await until(()=>cdp.eval(`document.querySelector('[data-oe-launch-active=true]').dataset.oeLaunchTarget==='academy'`),'wrap last tool')
 await key(cdp,'ArrowDown','ArrowDown',40);await until(()=>cdp.eval(`document.querySelector('[data-oe-launch-active=true]').dataset.oeLaunchTarget==='overview'`),'wrap first tool')
 await search(cdp,setInput,until,'MRF',1);assert.equal(await cdp.eval(`document.querySelector('[data-oe-launch-active=true]').dataset.oeLaunchTarget`),'mrf')
 await key(cdp,'Enter','Enter',13);await closed(cdp,until);await route(cdp,until,'#mrf-lab');await open(cdp,until)
 await search(cdp,setInput,until,'zzzz-unmatched',0);await key(cdp,'Enter','Enter',13);assert.ok(await cdp.eval(`document.getElementById('oe-launcher').open`))
 await search(cdp,setInput,until,'methane',1);assert.equal(await cdp.eval(`document.querySelector('[data-oe-launch-active=true]').dataset.oeLaunchTarget`),'gas')
 await key(cdp,'Enter','Enter',13);await closed(cdp,until);await route(cdp,until,'#gas-lab')
 await language('tr');await open(cdp,until);await search(cdp,setInput,until,'nufus',1);assert.equal(await cdp.eval(`document.querySelector('[data-oe-launch-active=true]').dataset.oeLaunchTarget`),'population');await click(cdp,'[data-oe-launcher-close]');await closed(cdp,until)
 await language('de');await open(cdp,until);await search(cdp,setInput,until,'Bevolkerung',1);assert.equal(await cdp.eval(`document.querySelector('[data-oe-launch-active=true]').dataset.oeLaunchTarget`),'population');await click(cdp,'[data-oe-launcher-close]');await closed(cdp,until)
 pass('Fifteen mode-aware tools, explicit MRF search and navigation, localized search, wraparound selection and empty state')
 await language('en');await modelMode(cdp,'Independent Labs');await until(()=>cdp.eval(`document.querySelector('[data-oe-nav="waste"]').hash==='#waste-lab'`),'independent launcher baseline')
 const before=await cdp.eval(`({value:document.getElementById('waste-rate').value,library:localStorage.getItem('openenviro.city-scenarios.v1')})`)
 await setInput('waste-rate','1.38');await click(cdp,'[data-oe-view="focused"]');await open(cdp,until);await search(cdp,setInput,until,'population',1);await key(cdp,'Enter','Enter',13);await route(cdp,until,'#population-lab')
 assert.equal(await cdp.eval(`document.getElementById('waste-rate').value`),'1.38')
 await open(cdp,until);await click(cdp,'[data-oe-launch-target="scenario"]');await route(cdp,until,'#city-scenario');await modelMode(cdp,'Connected City');await until(()=>cdp.eval(`document.querySelector('[data-oe-nav="population"]').hash==='#city-population-lab'`),'connected population destination')
 await open(cdp,until);await click(cdp,'[data-oe-launch-target="population"]');await route(cdp,until,'#city-population-lab')
 await open(cdp,until);await click(cdp,'[data-oe-launch-target="scenario"]');await route(cdp,until,'#city-scenario');await modelMode(cdp,'Independent Labs');await until(()=>cdp.eval(`document.querySelector('[data-oe-nav="waste"]').hash==='#waste-lab'`),'restored independent mode')
 await open(cdp,until);await click(cdp,'[data-oe-launch-target="waste"]');await route(cdp,until,'#waste-lab');assert.equal(await cdp.eval(`document.getElementById('waste-rate').value`),'1.38');await setInput('waste-rate',before.value)
 assert.equal(await cdp.eval(`localStorage.getItem('openenviro.city-scenarios.v1')`),before.library)
 await click(cdp,'[data-oe-view="all"]');pass('Focused and connected/independent launcher routes preserve laboratory drafts and saved city records')
 await cdp.send('Accessibility.enable')
 for(const theme of ['dark','light']){await select(cdp,'oe-theme-select',theme);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${lit(theme)}`),'launcher theme');for(const lang of ['en','tr','de']){await language(lang);for(const width of [320,390,768,1440]){
   await viewport(width);await open(cdp,until);await delay(80)
   const r=await cdp.eval(`(()=>{const d=document.getElementById('oe-launcher'),b=d.getBoundingClientRect(),w=document.documentElement.clientWidth;return {w,scroll:document.documentElement.scrollWidth,left:b.left,right:b.right,top:b.top,bottom:b.bottom,height:innerHeight,targets:[...d.querySelectorAll('button,input')].map(e=>e.getBoundingClientRect().height),trigger:document.querySelector('[data-oe-launcher-open]').getBoundingClientRect().height,title:d.querySelector('h2').textContent.trim()}})()`)
   assert.ok(r.scroll<=r.w+2&&r.left>=0&&r.right<=r.w+1&&r.top>=0&&r.bottom<=r.height+1&&r.targets.every(h=>h>=43)&&r.trigger>=43&&r.title,`${theme}/${lang}/${width}: ${JSON.stringify(r)}`)
   if(width===390){const nodes=(await cdp.send('Accessibility.getFullAXTree')).nodes;assert.ok(nodes.some(n=>!n.ignored&&n.role?.value==='dialog'&&n.name?.value===r.title));assert.deepEqual(inspectAX(nodes),[])}
   await click(cdp,'[data-oe-launcher-close]');await closed(cdp,until)
 }}}
 await cdp.send('Accessibility.disable');pass('Launcher fits twenty-four theme/language/viewport combinations with named modal, controls and touch targets')
 await language('en');await viewport(1440);await open(cdp,until);await click(cdp,'[data-oe-launch-target="overview"]');await route(cdp,until,'#city-dashboard')
 const guide=await cdp.eval(`(()=>{const e=document.querySelector('.oe-start');return {cards:e.querySelectorAll('article').length,links:[...e.querySelectorAll('article a')].map(a=>a.getAttribute('href')),safe:e.querySelector('details p').textContent,release:e.querySelector('a[href$="/releases"]').href}})()`)
 assert.equal(guide.cards,3);assert.deepEqual(guide.links,['#oe-guided-start','#city-scenario','#engineering-academy']);assert.ok(guide.safe.includes('not guaranteed after a reload')&&guide.safe.includes('not a certified engineering design'));assert.ok(guide.release.endsWith('/releases'))
 const dir=process.env.OPENENVIRO_DESIGN_SCREENSHOTS;if(dir){const out=resolve(dir);await mkdir(out,{recursive:true});await cdp.eval(`document.querySelector('.oe-start').scrollIntoView({block:'start',behavior:'instant'});true`);await delay(150);await screenshot(cdp,out,'quick-start-en.png');await language('tr');await viewport(390);await open(cdp,until);await search(cdp,setInput,until,'metan',1);await delay(150);await screenshot(cdp,out,'launcher-tr-mobile.png');await click(cdp,'[data-oe-launcher-close]');await closed(cdp,until)}
 await language('en');await viewport(1280);pass('Quick-start guide explains model modes, local backups and screening limits; visual evidence captured')
}
export async function verifyLauncherOffline({cdp,until,pass}){
 assert.equal(await cdp.eval('navigator.onLine'),false);await open(cdp,until);assert.deepEqual(await targets(cdp),expectedTargets);await click(cdp,'[data-oe-launch-target="mrf"]');await closed(cdp,until);await route(cdp,until,'#mrf-lab');await open(cdp,until);await click(cdp,'[data-oe-launch-target="gas"]');await closed(cdp,until);await route(cdp,until,'#gas-lab');pass('Tool launcher, explicit MRF route and model navigation remain available after real offline reload')
}
