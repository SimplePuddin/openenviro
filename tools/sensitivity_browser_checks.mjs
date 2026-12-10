/** A04 browser acceptance: real model, local downloads, stale results and offline replay. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {replaySensitivity} from './science/replay_sensitivity.mjs';
import {sensitivityCsv} from '../apps/web/src/gasSensitivity.ts';
const lit=JSON.stringify;
const click=(cdp,s)=>cdp.eval(`(()=>{const e=document.querySelector(${lit(s)});if(!e)throw Error('Missing sensitivity control '+${lit(s)});e.click();return true})()`);
const select=(cdp,id,value)=>cdp.eval(`(()=>{const e=document.getElementById(${lit(id)});if(!e)throw Error('Missing select');e.value=${lit(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
const read=cdp=>cdp.eval(`(()=>{const e=document.querySelector('[data-oe-sensitivity-results]');if(!e)return null;return {baseline:Number(e.dataset.baseline),year:Number(e.dataset.year),metric:e.dataset.metric,rows:[...e.querySelectorAll('[data-oe-sensitivity-parameter]')].map(r=>({parameter:r.dataset.oeSensitivityParameter,low:r.dataset.low===''?null:Number(r.dataset.low),high:r.dataset.high===''?null:Number(r.dataset.high)}))}})()`);
const ready=(cdp,until)=>until(()=>read(cdp),'current sensitivity results');
const open=(cdp,until)=>until(()=>cdp.eval(`(()=>{const e=document.getElementById('gas-sensitivity');if(!e)return false;e.open=true;return !!e.getClientRects().length&&!!document.getElementById('gas-sensitivity-run')})()`),'visible and loaded gas sensitivity panel');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1e-7,Math.abs(b)*1e-12),`${a} != ${b}`);
const stale=(cdp,until)=>until(()=>cdp.eval(`!!document.querySelector('[data-oe-sensitivity-stale]')&&!document.querySelector('[data-oe-sensitivity-results]')&&!document.getElementById('gas-sensitivity-csv')&&!document.getElementById('gas-sensitivity-json')`),'stale results and export hidden');
async function run(cdp,until){await click(cdp,'#gas-sensitivity-run');await ready(cdp,until);return read(cdp)}
/** Fail fast on the exact FIX1 state/DOM regression before expensive archive checks. */
export async function verifySensitivityInputContract({cdp,setInput,until,pass}) {
  await until(()=>cdp.eval(`!!document.getElementById('gas-sensitivity')&&document.getElementById('gas-potential-source')?.value==='manual'`),'valid initial manual gas scenario');
  const formContract=()=>cdp.eval(`['gas-sensitivity-metric','gas-sensitivity-range'].map(id=>document.getElementById(id)?.value??null)`);
  assert.deepEqual(await formContract(),['annualMethane','20'],'Persistent input contract before first load');
  const originalL0=await cdp.eval(`document.getElementById('gas-l0').value`);
  await setInput('gas-l0','');await until(()=>cdp.eval(`!document.getElementById('gas-sensitivity')`),'invalid gas removes result disclosure');
  await setInput('gas-l0',originalL0);await until(()=>cdp.eval(`!!document.getElementById('gas-sensitivity')`),'valid gas remount');
  assert.deepEqual(await formContract(),['annualMethane','20'],'Restored inputs must exist even while disclosure stays closed');
  assert.equal(await cdp.eval(`document.getElementById('gas-sensitivity').open||!!document.getElementById('gas-sensitivity-run')`),false);
  pass('PR26 FIX2: invalid-to-valid gas remount restores exact input controls without loading calculation');
}
export async function verifySensitivity({cdp,viewport,language,setInput,until,pass,delay,profile}) {
  await language('en');await viewport(1440);await click(cdp,'[data-oe-view="all"]');
  const saved=await cdp.eval(`({mode:document.getElementById('gas-potential-source').value,year:document.getElementById('gas-simulation-year').value,theme:document.getElementById('oe-theme-select').value,library:localStorage.getItem('openenviro.city-scenarios.v1'),drafts:[...document.querySelectorAll('#gas-lab input')].map(e=>[e.id,e.value]),open:document.getElementById('gas-sensitivity').open})`);
  assert.equal(await cdp.eval(`!!document.getElementById('gas-sensitivity-run')`),false,'Advanced gas computation must not mount at startup');
  await select(cdp,'gas-potential-source','manual');
  await open(cdp,until);
  pass('PR26 repair: opening the gas disclosure loads the advanced controls on demand');
  await select(cdp,'gas-sensitivity-metric','annualMethane');await select(cdp,'gas-sensitivity-range','20');
  const first=await run(cdp,until);assert.equal(first.rows.length,4);assert.ok(first.baseline>0);
  for(const key of ['methanePotential','wasteMass']){const r=first.rows.find(x=>x.parameter===key);assert.ok(r);near(r.low,first.baseline*.8);near(r.high,first.baseline*1.2)}
  const col=first.rows.find(x=>x.parameter==='collection');near(col.low,first.baseline);near(col.high,first.baseline);
  pass('A04 real gas sensitivity: manual L0 and intake response; collection does not change generated methane');
  const oldL0=await cdp.eval(`document.getElementById('gas-l0').value`);
  await setInput('gas-l0',String(Number(oldL0)*1.1));await stale(cdp,until);const changed=await run(cdp,until);near(changed.baseline,first.baseline*1.1);
  await setInput('gas-l0',oldL0);await stale(cdp,until);await run(cdp,until);
  const next=await cdp.eval(`(()=>{const e=document.getElementById('gas-simulation-year');return Number(e.value)<Number(e.max)?Number(e.value)+1:Number(e.value)-1})()`);
  await setInput('gas-simulation-year',String(next));await stale(cdp,until);assert.equal((await run(cdp,until)).year,next);
  await setInput('gas-simulation-year',saved.year);await stale(cdp,until);
  await select(cdp,'gas-sensitivity-metric','annualElectricity');await select(cdp,'gas-sensitivity-range','100');const electricity=await run(cdp,until);assert.equal(electricity.metric,'annualElectricity');assert.equal(electricity.rows.length,4);
  pass('A04 input, year, metric and range changes invalidate results and downloads until recalculation');
  await select(cdp,'gas-potential-source','buswell');await stale(cdp,until);await select(cdp,'gas-sensitivity-metric','annualMethane');await select(cdp,'gas-sensitivity-range','20');
  const buswell=await run(cdp,until);assert.equal(buswell.rows.length,5);assert.ok(buswell.rows.some(r=>r.parameter==='moisture')&&buswell.rows.some(r=>r.parameter==='biodegradation')&&!buswell.rows.some(r=>r.parameter==='methanePotential'));
  pass('A04 Buswell mode uses grouped moisture and biodegradation, not inactive manual L0');
  const downloads=join(profile,'oe-sensitivity-downloads');await mkdir(downloads,{recursive:true});
  try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}
  await click(cdp,'#gas-sensitivity-json');await click(cdp,'#gas-sensitivity-csv');
  const prefix=join(downloads,`openenviro-gas-sensitivity-${buswell.year}`);
  const snapshot=await until(async()=>JSON.parse(await readFile(prefix+'.json','utf8')),'real sensitivity JSON download');
  const replayed=replaySensitivity(snapshot);near(replayed.baseline,buswell.baseline);assert.equal(replayed.rows.length,5);
  const csv=await until(async()=>{const s=await readFile(prefix+'.csv','utf8');return s.endsWith('\r\n')?s:false},'real sensitivity CSV download');
  assert.equal(csv,sensitivityCsv(snapshot.report));assert.equal(snapshot.input.potentialMode,'buswell');
  pass('A04 actual JSON and CSV downloads reproduce the complete report using repository model code');
  for(const theme of ['dark','light']){await select(cdp,'oe-theme-select',theme);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${lit(theme)}`),'sensitivity theme');for(const lang of ['en','tr','de']){await language(lang);for(const width of [320,390,768,1440]){
    await viewport(width);await delay(60);const r=await cdp.eval(`(()=>{const e=document.getElementById('gas-sensitivity'),w=document.documentElement.clientWidth;return {w,scroll:document.documentElement.scrollWidth,right:e.getBoundingClientRect().right,targets:[...e.querySelectorAll('button,select,summary')].map(x=>({control:x.id||x.tagName.toLowerCase(),height:x.getBoundingClientRect().height,width:x.getBoundingClientRect().width,minHeight:getComputedStyle(x).minHeight})),labels:[...e.querySelectorAll('select')].every(s=>s.labels?.length),table:!!e.querySelector('table caption')&&e.querySelectorAll('th[scope=row]').length===5}})()`);
    assert.ok(r.scroll<=r.w+2&&r.right<=r.w+2&&r.targets.length===6&&r.targets.every(t=>t.height>=44&&t.width>=44)&&r.labels&&r.table,`${theme}/${lang}/${width} ${JSON.stringify(r)}`)
    const closed=await cdp.eval(`(()=>{const e=document.getElementById('gas-sensitivity'),s=e.querySelector('summary');e.open=false;try{const r=s.getBoundingClientRect();return {height:r.height,width:r.width,control:'summary (closed)',minHeight:getComputedStyle(s).minHeight}}finally{e.open=true}})()`);
    assert.ok(closed.height>=44&&closed.width>=44,`${theme}/${lang}/${width} ${JSON.stringify(closed)}`)
  }}}
  pass('A04 twenty-four theme, language and viewport combinations with accessible table and 44px controls (open and closed)');
  const output=process.env.OPENENVIRO_DESIGN_SCREENSHOTS;
  if(output){const dir=resolve(output);await mkdir(dir,{recursive:true});for(const [lang,width,name] of [['en',1440,'sensitivity-en.png'],['tr',390,'sensitivity-tr-mobile.png']]){await language(lang);await viewport(width);await cdp.eval(`document.getElementById('gas-sensitivity').scrollIntoView({block:'start',behavior:'instant'});true`);await delay(150);const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,name),Buffer.from(shot.data,'base64'))}}
  await language('en');await viewport(1280);await select(cdp,'oe-theme-select',saved.theme);await select(cdp,'gas-potential-source',saved.mode);await setInput('gas-simulation-year',saved.year);await until(()=>cdp.eval(`!!document.getElementById('gas-sensitivity')`),'restored gas baseline');
  await cdp.eval(`document.getElementById('gas-sensitivity').open=${saved.open};true`);
  assert.equal(await cdp.eval(`localStorage.getItem('openenviro.city-scenarios.v1')`),saved.library);
  const after=await cdp.eval(`([...document.querySelectorAll('#gas-lab input')].map(e=>[e.id,e.value]))`);assert.deepEqual(after,saved.drafts);
  pass('A04 visual evidence and complete original gas input and scenario library preservation');
}
export async function verifySensitivityOffline({cdp,until,pass}) {
  assert.equal(await cdp.eval('navigator.onLine'),false);
  assert.equal(await cdp.eval(`!!document.getElementById('gas-sensitivity-run')`),false,'Offline reload must not eagerly mount sensitivity');
  assert.deepEqual(await cdp.eval(`['gas-sensitivity-metric','gas-sensitivity-range'].map(id=>document.getElementById(id)?.value??null)`),['annualMethane','20'],'Offline cold start has its exact input contract');
  await open(cdp,until);const r=await run(cdp,until);assert.ok(Number.isFinite(r.baseline)&&r.rows.length>=4);await cdp.eval(`document.getElementById('gas-sensitivity').open=false;true`);
  pass('A04 real offline reload supports local sensitivity calculations without network access');
}
