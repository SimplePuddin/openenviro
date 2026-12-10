/** PR06 starts with original teaching inputs; historical regressions opt in explicitly. */
import assert from 'node:assert/strict'

const lit=JSON.stringify
export const EXPERT_LABS=['population','waste','composition','chemistry','biodegradability','fleet','fleet-network','compost','landfill','gas']
export const PR06_EXPERT_BROWSER_CHECK_COUNT=2
const statuses=cdp=>cdp.eval(`([...document.querySelectorAll('[data-oe-expert-provenance]')].map(e=>({id:e.dataset.oeExpertProvenance,status:e.dataset.status,text:e.textContent})))`)
const city=cdp=>cdp.eval(`({name:document.querySelector('.oe-library-active strong')?.textContent,city:document.querySelector('.oe-library-active span')?.textContent,library:localStorage.getItem('openenviro.city-scenarios.v1')})`)
const close=(actual,expected)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=Math.max(1e-8,1e-10*Math.abs(expected)),`${actual} != ${expected}`)

export function checkExpertStatuses(rows,status){
 assert.equal(rows.length,EXPERT_LABS.length,'Every independent expert scope must expose its source')
 assert.deepEqual(rows.map(r=>r.id).sort(),[...EXPERT_LABS].sort(),'Source scopes must be unique and complete')
 for(const row of rows){assert.equal(row.status,status,row.id+' source');assert.ok(row.text?.trim(),row.id+' visible source explanation')}
}

/** Fixture setup only: no old numerical assertion or pass is replaced. */
export async function restoreExpertReferences({cdp,until},labs=EXPERT_LABS){
 for(const id of labs){
  await cdp.eval(`(()=>{const b=document.querySelector('[data-oe-expert-reference="'+${lit(id)}+'"]');if(!b||b.disabled)throw Error('Missing historical expert action: '+${lit(id)});const details=b.closest('details[data-oe-waste-history]');if(details)details.open=true;b.click();if(details)details.open=false;return true})()`)
  await until(()=>cdp.eval(`document.querySelector('[data-oe-expert-provenance="'+${lit(id)}+'"]')?.dataset.status==='HISTORICAL_REFERENCE'`),'explicit historical '+id)
 }
}

export async function verifyExpertDefaults({cdp,language,setInput,until,pass}){
 await language('en')
 const before=await city(cdp)
 checkExpertStatuses(await statuses(cdp),'SYNTHETIC')
 const fields={
  'city-name':'Synthetic municipality',firstYear:'2025',firstPopulation:'240000',baseYear:'2030',basePopulation:'250000',endYear:'2070','target-year':'2050',
  population:'250000','waste-rate':'0.95','fleet-dailyWaste':'75','network-load':'150','network-hcsPayload':'5','compost-feed':'75','landfill-density':'0.72','gas-l0':'90',
 }
 const values=await cdp.eval(`Object.fromEntries(${lit(Object.keys(fields))}.map(id=>[id,document.getElementById(id)?.value]))`)
 assert.deepEqual(values,fields,'Fresh expert inputs are independent invented examples, not renamed historical data')
 const materialValues=await cdp.eval(`Object.fromEntries(['Paper and cardboard share','Food share','Paper and cardboard C percentage','Food C percentage','Paper and cardboard biodegradable percentage','Food biodegradable percentage'].map(label=>[label,document.querySelector('input[aria-label="'+label+'"]')?.value]))`)
 assert.deepEqual(materialValues,{'Paper and cardboard share':'18','Food share':'45','Paper and cardboard C percentage':'44','Food C percentage':'46','Paper and cardboard biodegradable percentage':'55','Food biodegradable percentage':'70'})
 assert.ok(await cdp.eval(`document.querySelector('#oe-waste-result h2').textContent.includes('237.50')`),'Independent Q = 250000 × 0.95 / 1000 benchmark')
 const landfill=await cdp.eval(`({status:document.querySelector('[data-oe-live-status]')?.dataset.oeLiveStatus,occupied:Number(document.querySelector('[data-oe-live-occupied]')?.dataset.oeLiveOccupied),gross:Number(document.querySelector('[data-oe-live-gross]')?.dataset.oeLiveGross)})`)
 assert.equal(landfill.status,'READY')
 const lifetime=Array.from({length:20},(_,i)=>250000*1.01**(i+1)*.95/1000*365*.65*(.45+.55*.12)).reduce((a,b)=>a+b,0)
 close(landfill.occupied,lifetime/.72*1.15)
 close(landfill.gross,18*600*420-2.5*(600+420)*18**2+4*2.5**2*18**3/3)
 pass('PR06 ten expert scopes start with original synthetic inputs and independently calculated waste and landfill outputs')

 await setInput('waste-rate','1.2')
 await until(()=>cdp.eval(`document.querySelector('[data-oe-expert-provenance="waste"]')?.dataset.status==='EDITED_ASSUMPTIONS'&&document.querySelector('#oe-waste-result h2').textContent.includes('300.00')`),'edited expert assumption changes its real result and source')
 for(const row of await statuses(cdp))assert.equal(row.status,row.id==='waste'?'EDITED_ASSUMPTIONS':'SYNTHETIC',row.id+' independent source')
 assert.deepEqual(await city(cdp),before,'Expert edits do not replace the shared city or save scenarios')
 await cdp.eval(`(()=>{const e=document.getElementById('landfill-source');e.value='waste-lab';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
 await until(()=>cdp.eval(`document.querySelector('[data-oe-live-status]')?.dataset.oeLiveStatus==='INVALID'`),'linked landfill requires an explicit reference year')
 await setInput('landfill-linked-year','2030')
 await until(()=>cdp.eval(`document.querySelector('[data-oe-live-status]')?.dataset.oeLiveStatus==='READY'&&document.querySelector('[data-oe-expert-provenance="landfill"]')?.dataset.status==='EDITED_ASSUMPTIONS'`),'explicit linked reference year retains edited local provenance')
 assert.equal((await statuses(cdp)).find(r=>r.id==='gas').status,'SYNTHETIC','Upstream changes do not certify or reclassify local gas chemistry')
 await restoreExpertReferences({cdp,until})
 checkExpertStatuses(await statuses(cdp),'HISTORICAL_REFERENCE')
 const historical=await until(()=>cdp.eval(`(()=>{const q=document.querySelector('[data-oe-live-status]');return q?.dataset.oeLiveStatus==='READY'?{density:document.getElementById('landfill-density').value,gross:Number(document.querySelector('[data-oe-live-gross]').dataset.oeLiveGross),occupied:Number(document.querySelector('[data-oe-live-occupied]').dataset.oeLiveOccupied)}:false})()`),'restored historical model')
 assert.equal(historical.density,'0.8');assert.equal(historical.gross,12960000);assert.ok(Math.abs(historical.occupied-10032251)<1)
 assert.deepEqual(await city(cdp),before)
 pass('PR06 edited assumptions change their local calculation; explicit historical loaders restore all ten source scopes and the original regression basis')
}
