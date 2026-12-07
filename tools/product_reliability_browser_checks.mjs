/** Product acceptance: real browser input, actual downloaded bytes, no storage mutations. */
import assert from 'node:assert/strict'
import {mkdir,readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
const lit=JSON.stringify
const click=(cdp,s)=>cdp.eval(`(()=>{const e=document.querySelector(${lit(s)});if(!e||e.disabled)throw Error('Unavailable reliability control: '+${lit(s)});e.click();return true})()`)
const textClick=(cdp,selector,label)=>cdp.eval(`(()=>{const e=Array.from(document.querySelectorAll(${lit(selector)})).find(x=>x.textContent.trim()===${lit(label)});if(!e||e.disabled)throw Error('Missing action '+${lit(label)});e.click();return true})()`)
const data=cdp=>cdp.eval(`(()=>{const q=s=>document.querySelector('#oe-live-landfill-report '+s);return {status:q('[data-oe-live-status]')?.dataset.oeLiveStatus,occupied:Number(q('[data-oe-live-occupied]')?.dataset.oeLiveOccupied),gross:Number(q('[data-oe-live-gross]')?.dataset.oeLiveGross),adequate:q('[data-oe-live-adequate]')?.dataset.oeLiveAdequate,reserve:q('[data-oe-live-reserve]')?.dataset.oeLiveReserve,disabled:[...document.querySelectorAll('[data-oe-live-download]')].every(e=>e.disabled)}})()`)
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1,`${a} != ${b}`)
const waitData=(cdp,until,status,adequate)=>until(async()=>{const d=await data(cdp);return d.status===status&&(adequate===undefined||d.adequate===adequate)?d:false},'live landfill '+status+' '+adequate)
const library=cdp=>cdp.eval(`localStorage.getItem('openenviro.city-scenarios.v1')`)
// Inspect complete, actual downloaded STORE ZIPs (the existing workbook writer is uncompressed).
async function downloadReferenceWorkbooks(cdp,until,dir){
 await mkdir(dir,{recursive:true});try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}
 for(const [kind,suffix,formula] of [['xlsx','-reference-results.xlsx',false],['formula','-reference-formula.xlsx',true]]){
  const selector='[data-oe-reference-download="'+kind+'"]';await until(()=>cdp.eval(`!!document.querySelector(${lit(selector)})&&!document.querySelector(${lit(selector)}).disabled`),'ready reference '+kind);await click(cdp,selector)
  const bytes=await until(async()=>{const names=(await readdir(dir)).filter(n=>n.endsWith(suffix));if(names.length!==1)return false;const b=await readFile(join(dir,names[0]));return b.length>22&&b.readUInt32LE(b.length-22)===0x06054b50?b:false},'actual reference '+kind+' workbook')
  assert.equal(bytes.readUInt32LE(0),0x04034b50);assert.ok(bytes.includes(Buffer.from('xl/workbook.xml'))&&bytes.includes(Buffer.from('xl/worksheets/sheet1.xml')),'missing workbook parts')
  assert.equal(bytes.includes(Buffer.from('<f>')),formula,'unexpected workbook formula mode');assert.ok(bytes.includes(Buffer.from('OPEN_REFERENCE_DISCREPANCY')),'scientific status missing from workbook')
 }
}
export async function verifyProductReliability({cdp,viewport,language,setInput,until,pass,profile}){
 await language('en');await viewport(1440);const old=await library(cdp)
 // Existing guided gate has restored historical city and independent mode. Reset the independent lab explicitly.
 await textClick(cdp,'#population-lab button','Load Sakarya');await until(()=>cdp.eval(`document.getElementById('endYear').value==='2100'`),'historical population restored')
 await cdp.eval(`(()=>{const s=document.querySelector('#population-lab select[id$="-example"]');if(!s)throw Error('No population example selector');s.value='decline';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
 await until(()=>cdp.eval(`document.querySelector('#population-lab select[id$="-example"]').value==='decline'`),'declining template')
 await textClick(cdp,'#population-lab button','Load example into preview');await until(()=>cdp.eval(`Array.from(document.querySelectorAll('#population-lab button')).some(e=>e.textContent.trim()==='Copy endpoints to form'&&!e.disabled)`),'decline preview copy')
 await textClick(cdp,'#population-lab button','Copy endpoints to form');await until(()=>cdp.eval(`document.getElementById('baseYear').value==='2020'&&document.getElementById('endYear').value==='2070'`),'valid decline horizon')
 await textClick(cdp,'#population-lab button','Apply scenario');await until(()=>cdp.eval(`document.getElementById('target-year').max==='2070'&&!document.querySelector('#population-lab [role="alert"]')`),'decline applies')
 await textClick(cdp,'#population-lab button','Load Sakarya');await until(()=>cdp.eval(`document.getElementById('endYear').value==='2100'&&document.getElementById('target-year').max==='2100'`),'population reference restored')
 pass('PR01 decline CSV example is valid after copy and apply; no silent clipping of population')
 const baseline=await waitData(cdp,until,'READY','true');near(baseline.gross,12960000);near(baseline.occupied,10032251)
 await setInput('landfill-density','0.6');const changed=await waitData(cdp,until,'READY','false');near(changed.occupied,13376335);near(changed.gross,12960000)
 const downloads=join(profile,'oe-current-landfill-downloads');await mkdir(downloads,{recursive:true});try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}
 await click(cdp,'[data-oe-live-download="json"]');const record=await until(async()=>{const r=JSON.parse(await readFile(join(downloads,'openenviro-current-landfill.json'),'utf8'));return r.kind==='openenviro-live-landfill-design'?r:false},'actual current JSON file');assert.equal(record.summary.occupiedVolume,changed.occupied);assert.equal(record.summary.grossVolume,changed.gross);assert.equal(record.summary.capacityAdequate,false);assert.equal(record.input.compactedDensity,.6);assert.equal(record.annual.at(-1).cumulativeOccupiedVolume,record.summary.occupiedVolume)
 await click(cdp,'[data-oe-live-download="html"]');const html=await until(async()=>{const h=await readFile(join(downloads,'openenviro-current-landfill.html'),'utf8');return h.endsWith('</html>')?h:false},'actual current HTML file');assert.ok(html.includes(String(record.summary.occupiedVolume))&&html.includes('Geometric capacity adequate</th><td>No'));assert.equal(await library(cdp),old);pass('PR01 current density decision matches screen, downloaded JSON and downloaded HTML at 0.6 t/m3')
 await setInput('landfill-density','0');const invalid=await waitData(cdp,until,'INVALID');assert.equal(invalid.disabled,true);assert.equal(invalid.adequate,undefined);await setInput('landfill-density','0.8');await waitData(cdp,until,'READY','true');pass('PR01 invalid landfill inputs disable both exports; restoring inputs recalculates')
 assert.ok(await cdp.eval(`document.querySelector('[data-oe-gas-reference-status="OPEN_REFERENCE_DISCREPANCY"]').textContent.includes('27520000')`));pass('PR01 gas lab displays unresolved scientific reference and composition boundary')
 await downloadReferenceWorkbooks(cdp,until,join(profile,'oe-pr01-reference-online'));pass('PR01 on-demand reference Excel and formula workbook downloads preserve scope and scientific status')
 // Preserve previous historical browser checks and library state.
 assert.equal(await library(cdp),old)
}
export async function verifyProductReliabilityOffline({cdp,until,pass,profile}){
 assert.equal(await cdp.eval('navigator.onLine'),false);const d=await waitData(cdp,until,'READY');assert.ok(Number.isFinite(d.occupied)&&Number.isFinite(d.gross)&&!d.disabled);pass('PR01 local current design snapshot and export controls remain available after real offline reload')
 const dir=join(profile,'oe-pr01-reference-offline');await downloadReferenceWorkbooks(cdp,until,dir)
 await click(cdp,'[data-oe-live-download="html"]');const html=await until(async()=>{const h=await readFile(join(dir,'openenviro-current-landfill.html'),'utf8');return h.endsWith('</html>')?h:false},'actual offline current HTML');assert.ok(html.includes(String(d.occupied))&&html.includes(String(d.gross)))
 pass('PR01 real offline downloads load both reference workbook writers and the current HTML serializer from cache')
}
