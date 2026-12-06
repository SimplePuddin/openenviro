/** D04-D05: exact production browser interactions, downloads and theme persistence. */
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
export function verifyChunkBudget(entries,pass){
  const js=entries.filter(e=>e.path.startsWith('assets/')&&e.path.endsWith('.js'))
  assert.ok(js.some(e=>/react-vendor.*\.js$/.test(e.path)),'Missing stable React vendor chunk')
  assert.ok(js.some(e=>/locale-data.*\.js$/.test(e.path)),'Missing separate locale-data chunk')
  const biggest=Math.max(...js.map(e=>e.size))
  assert.ok(biggest<=500000,`JavaScript chunk exceeds 500 kB: ${biggest} bytes`)
  console.log('DESIGN JS BUDGET:',JSON.stringify({chunks:js.length,largest:biggest,total:js.reduce((a,e)=>a+e.size,0)}))
  pass('Separate React and locale data chunks; JavaScript chunk budget <= 500 kB')
}
export async function verifyDesign({cdp,viewport,language,until,pass,delay,profile}){
  const theme=async value=>{
    await cdp.eval(`(()=>{const s=document.querySelector('#oe-theme-select');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
    await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${JSON.stringify(value)}`),'theme '+value)
  }
  const scheme=async value=>cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value},{name:'prefers-reduced-motion',value:'reduce'}]})
  const actualScheme=()=>cdp.eval(`getComputedStyle(document.documentElement).colorScheme`)
  await viewport(1440);await language('en')
  await until(()=>cdp.eval(`document.querySelectorAll('.oe-chart-inspector').length===5`),'five real annual chart inspectors')
  const pop=await cdp.eval(`(()=>{const p=document.querySelector('.population-chart'),s=p.querySelector('[data-oe-chart-year]');return {year:s.value,design:document.getElementById('target-year').value,first:s.options[0].value,last:s.options[s.options.length-1].value,count:s.options.length}})()`)
  assert.equal(pop.year,pop.design);assert.ok(pop.count>1)
  await cdp.eval(`(()=>{const p=document.querySelector('.population-chart'),s=p.querySelector('[data-oe-chart-year]');s.value=s.options[0].value;s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
  await until(()=>cdp.eval(`(()=>{const p=document.querySelector('.population-chart'),s=p.querySelector('[data-oe-chart-year]');return s.value===s.options[0].value&&p.querySelector('[data-oe-year=previous]').disabled&&[...p.querySelectorAll('[data-oe-chart-value]')].every((x,i)=>x.textContent===p.querySelectorAll('.oe-chart-table tbody tr:first-child td')[i].textContent)})()`),'explorer displays exact first table row')
  await cdp.eval(`document.querySelector('.population-chart [data-oe-year=next]').click();true`)
  await until(()=>cdp.eval(`(()=>{const p=document.querySelector('.population-chart'),s=p.querySelector('[data-oe-chart-year]');return s.value===s.options[1].value})()`),'next annual result')
  await cdp.eval(`document.querySelector('.population-chart [data-oe-year=design]').click();true`)
  await until(()=>cdp.eval(`document.querySelector('.population-chart [data-oe-chart-year]').value===document.getElementById('target-year').value`),'return to engineering design year')
  assert.equal(await cdp.eval(`document.getElementById('target-year').value`),pop.design)
  pass('Five chart inspectors, exact table values, year stepping and no engineering input mutation')
  const downloads=join(profile,'oe-downloads');await mkdir(downloads,{recursive:true})
  try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}
  await cdp.eval(`document.querySelector('.population-chart .oe-inspector-export').click();true`)
  const csv=await until(async()=>{const b=await readFile(join(downloads,`openenviro-chart-${pop.first}-${pop.last}.csv`),'utf8');return b.endsWith('\r\n')&&b.split('\r\n').length===pop.count+2?b:false},'actual annual CSV download')
  assert.ok(csv.startsWith('\uFEFF"Year",'));assert.ok(csv.includes('\r\n'+pop.first+','));assert.ok(csv.includes('\r\n'+pop.last+','))
  assert.ok(csv.split('\r\n').slice(1,-1).every(line=>{const row=line.split(',');return row.length===3&&row.every(v=>v!==''&&Number.isFinite(Number(v)))}))
  pass('Actual browser CSV download contains the full numeric annual schedule')
  await theme('light');await until(async()=>await actualScheme()==='light','light theme computed')
  const contrast=await cdp.eval(`(()=>{const read=s=>{const m=s.match(/\\d+(?:\\.\\d+)?/g);return m.slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0)};const checks=[['.oe-workspace','.oe-workspace-main > .hero'],['#oe-theme-select','#oe-theme-select'],['.oe-inspector-stat strong','.oe-inspector-stat'],['.oe-dash-stat strong','.oe-dash-stat'],['.oe-academy .oe-ac-kicker','.oe-academy']];return checks.slice(1).map(([fg,bg])=>{const x=read(getComputedStyle(document.querySelector(fg)).color),y=read(getComputedStyle(document.querySelector(bg)).backgroundColor);return [fg,(Math.max(x,y)+.05)/(Math.min(x,y)+.05)]})})()`)
  assert.ok(contrast.every(x=>x[1]>=4.5),JSON.stringify(contrast))
  assert.equal(await cdp.eval(`localStorage.getItem('openenviro.design.theme.v1')`),'light')
  assert.equal(await cdp.eval(`getComputedStyle(document.querySelector('.population-chart polyline')).stroke`),'rgb(35, 93, 154)')
  await theme('dark');await until(async()=>await actualScheme()==='dark','dark theme computed')
  assert.equal(await cdp.eval(`getComputedStyle(document.querySelector('.population-chart polyline')).stroke`),'rgb(96, 165, 250)')
  await theme('system');await scheme('light');await until(async()=>await actualScheme()==='light','system light')
  await scheme('dark');await until(async()=>await actualScheme()==='dark','system dark')
  pass('Persistent dark, light and system themes with computed chart colors and key contrast checks')
  await theme('light')
  for(const lang of ['en','tr','de']){
    await language(lang)
    for(const width of [320,390,768,1440]){
      await viewport(width);await delay(90)
      const dimensions=await cdp.eval(`(()=>{const e=document.documentElement;return {width:e.clientWidth,scroll:e.scrollWidth,panels:[...document.querySelectorAll('.oe-chart-inspector')].filter(x=>x.getClientRects().length).map(x=>({width:x.clientWidth,scroll:x.scrollWidth}))}})()`)
      assert.ok(dimensions.scroll<=dimensions.width+2&&dimensions.panels.every(p=>p.scroll<=p.width+2),lang+'/'+width+': '+JSON.stringify(dimensions))
    }
  }
  pass('Light theme fits twelve language/viewport combinations including all chart inspectors')
  const output=process.env.OPENENVIRO_DESIGN_SCREENSHOTS
  if(output){
    const dir=resolve(output);await mkdir(dir,{recursive:true})
    for(const [lang,width,id,file] of [['en',1440,'oe-workspace-top','light-desktop.png'],['en',1440,'city-dashboard','light-dashboard.png'],['tr',390,'population-lab','light-mobile-lab.png']]){
      await language(lang);await viewport(width);await cdp.eval(`document.getElementById(${JSON.stringify(id)}).scrollIntoView({block:'start'});true`);await delay(200)
      const image=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,file),Buffer.from(image.data,'base64'))
    }
  }
  await theme('dark');await language('en');await viewport(1280)
  pass('Additional light-theme visual evidence captured when requested')
}
