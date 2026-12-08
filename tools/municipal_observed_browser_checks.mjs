/** Actual published mass rows, explicit scopes, real JSON files and offline use. */
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {municipalObservedRecord} from '../packages/core/src/municipalObserved.ts'

const lit=JSON.stringify
const panel='[data-oe-municipal-observed]'
const provenance='[data-oe-municipal-observed-provenance]'
const filename='openenviro-milton-keynes-observed-2024-25.json'
const published={
 'household-total':116098,'household-recycled':73375,'household-dry':35515,
 'household-organic':37860,'household-not-recycled':42723,
 'all-total':122540,'all-landfill':488,'all-efw':42563,'all-incineration':12,
 'all-recycled':77981,'all-other':1497,'intermediate':60941,
 'category-sum':122541,'difference':1,
}
const workbookUrl='https://assets.publishing.service.gov.uk/media/69c68a6578ca1aa5a63609c3/LA_and_Regional_Spreadsheet_2024-25.ods'
const publicationUrl='https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results/local-authority-collected-waste-management-annual-results-202425'
const workbookSha256='81884b926434a1064f127b93aec466b9bb1017c892e5ddafb2f951dd8a36bf86'
const click=(cdp,selector)=>cdp.eval(`(()=>{const e=document.querySelector(${lit(selector)});if(!e||e.disabled)throw Error('Missing observed-data control '+${lit(selector)});e.click();return true})()`)
const stored=cdp=>cdp.eval(`JSON.stringify(['localStorage','sessionStorage'].map(name=>[name,Object.fromEntries(Object.keys(window[name]).sort().map(k=>[k,window[name].getItem(k)]))]))`)
const workspace=cdp=>cdp.eval(`JSON.stringify({inputs:[...document.querySelectorAll('input,textarea,select')].filter(e=>!['oe-language-select','oe-theme-select'].includes(e.id)).map(e=>[e.id,e.name,e.type,e.value,e.checked]),policy:document.querySelector('[data-oe-policy-result]')?.dataset.oePolicySchema,savedMass:document.querySelector('[data-oe-policy-saved-mass]')?.dataset.oePolicySavedMass,hash:location.hash,scenario:!!document.querySelector('[data-oe-municipal-scenario]')})`)
const show=(cdp,outer,details)=>cdp.eval(`(()=>{const e=document.querySelector('[data-oe-municipal]'),p=document.querySelector(${lit(provenance)});if(!e||!p)throw Error('Missing observed-data disclosure');e.open=${lit(outer)};p.open=${lit(details)};return true})()`)
const theme=(cdp,value)=>cdp.eval(`(()=>{const e=document.getElementById('oe-theme-select');e.value=${lit(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
const view=cdp=>cdp.eval(`(()=>{const e=document.querySelector(${lit(panel)});if(!e)return null;const get=key=>{const x=e.querySelector('[data-oe-observed-'+key+']');return {value:x?.getAttribute('data-oe-observed-'+key),text:x?.textContent}};return {status:e.dataset.oeMunicipalObserved,visible:!!e.getClientRects().length,values:Object.fromEntries(${lit(Object.keys(published))}.map(key=>[key,get(key)])),householdLandfill:get('household-landfill'),inputs:e.querySelectorAll('input,textarea,select').length,downloadDisabled:e.querySelector('[data-oe-municipal-observed-download]')?.disabled,source:e.querySelector('[data-oe-municipal-observed-source]')?.href,workbook:e.querySelector('[data-oe-municipal-observed-workbook]')?.href,text:e.textContent}})()`)

async function ready(cdp,until){
 await until(()=>cdp.eval(`!!document.querySelector(${lit(panel)})&&!!document.querySelector(${lit(provenance)})`),'published municipal observations mounted')
 await show(cdp,true,false)
 return until(async()=>{const v=await view(cdp);return v?.status==='READY'&&v.visible?v:false},'published municipal observations ready')
}
function matches(v,lang='en'){
 assert.equal(v.status,'READY');assert.equal(v.inputs,0);assert.equal(v.downloadDisabled,false)
 const fmt=new Intl.NumberFormat({en:'en-US',tr:'tr-TR',de:'de-DE'}[lang])
 for(const [key,value] of Object.entries(published)){
  assert.equal(Number(v.values[key]?.value),value,'Published source value '+key)
  assert.ok(v.values[key]?.text?.includes(fmt.format(value)),'Visible localized published value '+key)
 }
 assert.equal(v.householdLandfill.value,'UNKNOWN')
 assert.ok(v.householdLandfill.text?.trim()&&!v.householdLandfill.text.includes('488'),'Household landfill is visibly unknown, not the all-waste figure')
 assert.equal(v.source,publicationUrl);assert.equal(v.workbook,workbookUrl)
}
function checkRecord(record){
 assert.deepEqual(record,municipalObservedRecord(),'Actual file equals the complete immutable observed record')
 assert.equal(record.source.workbookSha256,workbookSha256);assert.equal(record.source.workbookBytes,2141218)
 assert.equal(record.source.rawWorkbookVerified,true);assert.equal(record.source.workbookUrl,workbookUrl)
 assert.equal(record.identity.financialYear,'2024-25');assert.equal(record.identity.onsCode,'E06000042')
 assert.equal(record.household.sheet,'Table_1');assert.equal(record.household.row,3582)
 assert.equal(record.household.tonnes.total,116098);assert.equal(record.household.tonnes.landfilled,null)
 assert.equal(record.household.cells.total,'H3582');assert.equal(record.household.cells.recycled,'I3582')
 assert.equal(record.allLocalAuthorityManaged.sheet,'Table_2');assert.equal(record.allLocalAuthorityManaged.row,1305)
 assert.equal(record.allLocalAuthorityManaged.tonnes.total,122540);assert.equal(record.allLocalAuthorityManaged.tonnes.landfilled,488)
 assert.equal(record.allLocalAuthorityManaged.cells.landfilled,'H1305');assert.equal(record.allLocalAuthorityManaged.cells.total,'M1305')
 assert.equal(record.allLocalAuthorityManaged.tonnes.intermediateInput,60941)
 assert.equal(record.allLocalAuthorityManaged.intermediateIsAdditionalTerminalCategory,false)
 assert.equal(record.checks.terminalCategorySumTonnes,122541)
 assert.equal(record.checks.terminalCategoriesMinusPublishedTotalTonnes,1)
 assert.equal(record.checks.balancingAdjustmentTonnes,0)
 assert.equal(record.checks.intermediateInputExcludedFromTerminalSum,true)
 assert.equal(record.nonHouseholdCollected.tonnes.estimatedRejects,null)
 assert.equal(record.nonHouseholdCollected.missing.estimatedRejects.display,'-')
}
async function snapshot(cdp,until,dir){
 await mkdir(dir,{recursive:true})
 try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}
 catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}
 await click(cdp,'[data-oe-municipal-observed-download]')
 const record=await until(async()=>JSON.parse(await readFile(join(dir,filename),'utf8')),'actual observed municipal JSON download')
 checkRecord(record)
 return record
}
async function activityAudit(cdp){
 await cdp.send('DOMStorage.enable')
 const requests=[],mutations=[]
 const listener=event=>{
  const message=JSON.parse(String(event.data))
  if(message.method==='Network.requestWillBeSent'&&/^https?:/.test(message.params.request.url))requests.push(message.params.request.url)
  if(/^DOMStorage\.domStorage(?:ItemAdded|ItemUpdated|ItemRemoved|ItemsCleared)$/.test(message.method||''))mutations.push(message.method)
 }
 cdp.socket.addEventListener('message',listener)
 return {requests,mutations,stop:async()=>{cdp.socket.removeEventListener('message',listener);await cdp.send('DOMStorage.disable')}}
}

export async function verifyMunicipalObserved({cdp,viewport,language,until,pass,delay,profile}){
 const original=await cdp.eval(`({language:document.getElementById('oe-language-select').value,theme:document.getElementById('oe-theme-select').value,width:innerWidth,policyOpen:document.querySelector('[data-oe-policy-open]').getAttribute('aria-expanded')==='true',outer:document.querySelector('[data-oe-municipal]')?.open||false,provenance:document.querySelector(${lit(provenance)})?.open||false})`)
 const originalStorage=await stored(cdp),originalWorkspace=await workspace(cdp)
 await language('en');await viewport(1440)
 if(!original.policyOpen)await click(cdp,'[data-oe-policy-open]')
 await ready(cdp,until)
 const before=await stored(cdp),active=await workspace(cdp),audit=await activityAudit(cdp)
 try{
  matches(await view(cdp))
  pass('PR05B observed household and all-authority masses retain separate scopes, unknown household landfill and read-only controls')
  await show(cdp,true,true)
  const v=await view(cdp);matches(v)
  assert.ok(v.text.includes(workbookSha256),'The inspected source checksum is visible in provenance')
  for(const cell of ['H3582','P3582','H1305','N1305'])assert.ok(v.text.includes(cell),'Visible source range endpoint '+cell)
  await snapshot(cdp,until,join(profile,'oe-pr05b-observed'))
  pass('PR05B actual JSON and visible provenance retain exact ODS cells, checksum, unadjusted 1-tonne difference and overlapping intermediate input')
  await show(cdp,false,false);await show(cdp,true,false)
  assert.equal(await stored(cdp),before);assert.equal(await workspace(cdp),active)
  assert.deepEqual(audit.requests,[],'Observed disclosures and JSON must not request network data')
  assert.deepEqual(audit.mutations,[],'Observed disclosures and JSON must not write local or session storage')
  pass('PR05B observed disclosures and actual download perform no HTTP request or storage write and leave every input and active calculation unchanged')
 }finally{await audit.stop()}

 // A long URL/hash and the full source tables must remain inside the existing grid.
 for(const th of ['dark','light']){
  await theme(cdp,th);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${lit(th)}`),'PR05B theme')
  for(const lang of ['en','tr','de']){
   await language(lang)
   for(const width of [320,390,768,1440]){
    await viewport(width);await delay(70)
    for(const [outer,details] of [[false,false],[true,false],[true,true]]){
     await show(cdp,outer,details)
     const m=await cdp.eval(`(()=>{
      const root=document.documentElement,outer=document.querySelector('[data-oe-municipal]'),e=document.querySelector(${lit(panel)}),provenance=document.querySelector(${lit(provenance)});
      const visible=x=>{const r=x.getBoundingClientRect();if(!r.width||!r.height)return false;for(let p=x.parentElement;p;p=p.parentElement){if(p.tagName==='DETAILS'&&!p.open&&!p.querySelector(':scope > summary')?.contains(x))return false}return true};
      const bounds=x=>{const r=x.getBoundingClientRect();return {left:r.left,right:r.right,w:r.width,h:r.height}};
      const controls=[...e.querySelectorAll('button,input,textarea,select,summary,a')].filter(visible).map(x=>({name:x.id||x.textContent.slice(0,60),...bounds(x)}));
      const scrollRegions=[...e.querySelectorAll('.oe-municipal-observed-table,[role="region"]')].filter(visible).map(x=>{const prior=x.scrollLeft;x.scrollLeft=x.scrollWidth;const travelled=x.scrollLeft;x.scrollLeft=prior;return {width:x.clientWidth,scroll:x.scrollWidth,travelled,label:x.getAttribute('aria-label'),role:x.getAttribute('role'),tabIndex:x.tabIndex,rows:x.querySelectorAll('tbody tr').length,caption:!!x.querySelector('caption')?.textContent,headers:x.querySelectorAll('th[scope="col"]').length,...bounds(x)}});
      return {w:root.clientWidth,s:root.scrollWidth,p:outer.clientWidth,ps:outer.scrollWidth,outer:outer.open,provenance:provenance.open,visible:visible(e),section:bounds(e),outerSummary:bounds(outer.querySelector(':scope > summary')),controls,scrollRegions,inputs:e.querySelectorAll('input,textarea,select').length}
     })()`)
     const label=lang+'/'+th+'/'+width+'/'+outer+'/'+details
     assert.ok(m.w>0&&m.p>0&&m.s<=m.w+2&&m.ps<=m.p+2&&m.outer===outer&&m.provenance===details,label+': '+JSON.stringify(m))
     assert.equal(m.visible,outer,label+' observed panel visibility');assert.equal(m.inputs,0)
     assert.ok(m.outerSummary.w>=43.99&&m.outerSummary.h>=43.99&&m.outerSummary.w<=m.p+2,label+' outer disclosure target')
     if(outer){
      matches(await view(cdp),lang)
      assert.ok(m.section.w>0&&m.section.w<=m.p+2&&m.section.right<=m.w+2,label+' observed section bounds')
      assert.ok(m.controls.length>=2&&m.controls.every(x=>x.w>=43.99&&x.h>=43.99&&x.w<=m.p+2&&x.left>=-2&&x.right<=m.w+2),label+' control bounds: '+JSON.stringify(m.controls))
      assert.equal(m.scrollRegions.length,2,label+' both published scope tables')
      assert.deepEqual(m.scrollRegions.map(x=>x.rows),[4,5],label+' complete published categories')
      for(const region of m.scrollRegions){assert.ok(region.width>0&&region.width<=m.p+2&&region.right<=m.w+2&&region.caption&&region.headers===2,label+' complete contained source table: '+JSON.stringify(region));if(region.scroll>region.width+2)assert.ok(region.travelled>0&&region.role==='region'&&region.label&&region.tabIndex===0,label+' overflow must be internally scrollable and accessible')}
     }else assert.equal(m.controls.length,0,label+' hidden observed controls')
    }
   }
  }
 }
 await language(original.language);await viewport(original.width);await theme(cdp,original.theme)
 await show(cdp,original.outer,original.provenance)
 if(!original.policyOpen)await click(cdp,'[data-oe-policy-open]')
 await until(async()=>await stored(cdp)===originalStorage&&await workspace(cdp)===originalWorkspace,'PR05B original workspace restored')
 pass('PR05B 72 language/theme/viewport/disclosure states retain contained source details, 44px controls and the previous workspace')
}

export async function verifyMunicipalObservedOffline({cdp,until,pass,profile}){
 assert.equal(await cdp.eval('navigator.onLine'),false)
 await ready(cdp,until)
 const before=await stored(cdp),active=await workspace(cdp),audit=await activityAudit(cdp)
 try{
  const lang=await cdp.eval(`document.getElementById('oe-language-select').value`)
  matches(await view(cdp),lang);await show(cdp,true,true)
  await snapshot(cdp,until,join(profile,'oe-pr05b-offline'))
  assert.equal(await cdp.eval('navigator.onLine'),false)
  assert.equal(await stored(cdp),before);assert.equal(await workspace(cdp),active)
  assert.deepEqual(audit.requests,[]);assert.deepEqual(audit.mutations,[])
  pass('PR05B cached observed scopes, provenance and actual unchanged JSON work after real offline reload without requests or writes')
 }finally{await audit.stop()}
}
