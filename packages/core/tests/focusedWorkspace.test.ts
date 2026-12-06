import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fragmentId,isPage,pageForFragment,pageTarget,PAGE_IDS,workspaceMode,flowValues,percentOfGenerated,sankeyLayout,selectedFlowRow,type FlowRow} from '../../../apps/web/src/focusedWorkspace.ts'
const row=(g=100,r=30,f=35,j=5,year=2060):FlowRow=>({year,dailyGenerated:g,dailyRecycled:r,dailyResidual:g-r,dailyCompostFeed:f,dailyDirectLandfill:g-r-f,dailyCompostReject:j,dailyCompostRetained:f-j,dailyLandfill:g-r-f+j})
const routes=[['#city-dashboard','overview'],['#oe-engineering-labs','overview'],['#oe-workspace-top','overview'],['#oe-material-flow','overview'],['#city-scenario','scenario'],['#scenario-manager','scenario'],['#scenario-comparison','scenario'],['#data-export','scenario'],['#oe-report-title','scenario'],['#population-lab','population'],['#city-population-lab','population'],['#waste-lab','waste'],['#city-waste-lab','waste'],['#waste-characterization','composition'],['#fleet-lab','fleet'],['#fleet-comparison','fleet'],['#compost-lab','compost'],['#landfill-lab','landfill'],['#gas-lab','gas'],['#engineering-academy','academy'],['#oe-ac-catalog','academy'],['#oe-ac-mission','academy'],['#oe-ac-profile','academy']] as const
for(const [hash,expected] of routes)test(`Route ${hash} resolves to ${expected}`,()=>assert.equal(pageForFragment(hash),expected))
for(const hash of ['','#','#%','x','#%00bad','#%7f','#'+ 'x'.repeat(520),'#constructor','#__proto__','#not-a-lab'])test(`Reject unknown or malformed fragment ${hash.slice(0,32)}`,()=>assert.equal(pageForFragment(hash),undefined))
test('Decode known percent-encoded fragment',()=>assert.equal(fragmentId('#city%2Ddashboard'),'city-dashboard'))
for(const page of PAGE_IDS)test(`Both modes retain canonical route for ${page}`,()=>{assert.equal(pageForFragment('#'+pageTarget(page,true)),page);assert.equal(pageForFragment('#'+pageTarget(page,false)),page);assert.ok(isPage(page))})
test('Unknown page rejected',()=>assert.equal(isPage('library'),false))
test('Mode-specific targets',()=>{assert.equal(pageTarget('population',true),'city-population-lab');assert.equal(pageTarget('waste',false),'waste-lab')})
test('Only exact focused preference enables focused pages',()=>{for(const x of [null,'all',true,'FOCUSED',{},''])assert.equal(workspaceMode(x),false);assert.equal(workspaceMode('focused'),true)})
test('Mass-flow values use source rows without reallocation',()=>{assert.deepEqual(flowValues(row()),{generated:100,recycled:30,residual:70,feed:35,direct:35,reject:5,retained:30,landfill:40})})
for(const k of Object.keys(row()).filter(k=>k!=='year') as (Exclude<keyof FlowRow,'year'>)[])test(`Reject invalid ${k}`,()=>{for(const bad of [-1,Infinity,NaN])assert.equal(flowValues({...row(),[k]:bad}),null)})
for(const k of ['dailyGenerated','dailyRecycled','dailyResidual','dailyCompostFeed','dailyDirectLandfill','dailyCompostReject','dailyCompostRetained','dailyLandfill'] as const)test(`Reject mass inconsistency in ${k}`,()=>assert.equal(flowValues({...row(),[k]:row()[k]+1}),null))
test('Invalid inspection year',()=>assert.equal(flowValues(row(100,30,35,5,2060.5)),null))
test('Zero generation yields no ribbons and undefined percentages',()=>{const v=flowValues(row(0,0,0,0))!;assert.deepEqual(sankeyLayout(v),{nodes:[],links:[]});assert.equal(percentOfGenerated(0,0),null)})
test('All recycled has one ribbon',()=>{const v=flowValues(row(100,100,0,0))!;assert.deepEqual(sankeyLayout(v).links.map(x=>x.key),['generated-recycled'])})
test('Direct landfill with no diversion',()=>{const v=flowValues(row(100,0,0,0))!;assert.equal(sankeyLayout(v).links.length,3);assert.equal(v.landfill,100)})
test('All compost feed rejected still lands in final landfill',()=>{const v=flowValues(row(100,0,100,100))!;assert.equal(v.retained,0);assert.equal(v.landfill,100);assert.ok(sankeyLayout(v).links.some(x=>x.key==='feed-landfill'&&x.value===100))})
test('Percentage derives from generation and rejects invalid denominator',()=>{assert.equal(percentOfGenerated(30,100),30);assert.equal(percentOfGenerated(0,100),0);for(const bad of [0,-1,Infinity,NaN])assert.equal(percentOfGenerated(1,bad),null)})
test('Year selection is read-only, with safe design and first-row fallback',()=>{const rows=[Object.freeze(row(100,30,35,5,2025)),Object.freeze(row(120,40,40,10,2060))];assert.equal(selectedFlowRow(rows,2025,2060),rows[0]);assert.equal(selectedFlowRow(rows,9999,2060),rows[1]);assert.equal(selectedFlowRow(rows,null,9999),rows[0]);assert.equal(selectedFlowRow([],null,2060),undefined)})
for(const total of [1e-200,1e-9,1,12345.6789,1e150,1e300])test(`Finite proportional layout for generation ${total}`,()=>{const v=flowValues(row(total,total*.3,total*.35,total*.05))!;assert.ok(v);const l=sankeyLayout(v);assert.equal(l.links.length,7);assert.ok(l.nodes.every(n=>Number.isFinite(n.height)&&n.height>=0&&n.y+n.height<=302));assert.ok(l.links.every(x=>!/(NaN|Infinity)/.test(x.path)));for(const n of l.nodes){const inbound=l.links.filter(x=>x.to===n.key).reduce((a,x)=>a+x.value/total,0);const outbound=l.links.filter(x=>x.from===n.key).reduce((a,x)=>a+x.value/total,0);if(n.key!=='generated')assert.ok(Math.abs(inbound-v[n.key]/total)<1e-10);if(!['recycled','retained','landfill'].includes(n.key))assert.ok(Math.abs(outbound-v[n.key]/total)<1e-10)}})
test('256 deterministic valid balances preserve flow widths and exact terminal mass',()=>{for(let i=0;i<256;i++){const g=100+i*13.7,r=g*(i%17)/17,residual=g-r,f=residual*(i%19)/19,j=f*(i%7)/7;const v=flowValues(row(g,r,f,j))!;assert.ok(v);assert.ok(Math.abs(v.recycled+v.retained+v.landfill-g)<g*1e-10);const l=sankeyLayout(v);assert.ok(l.links.every(x=>x.value>0&&x.path.startsWith('M')&&x.path.endsWith(' Z')));assert.ok(l.nodes.every(n=>n.y+n.height<=302))}})
// Regression: retain the original C0/DEL fragment contract without no-control-regex.
test('All C0 characters rejected both raw and percent encoded',()=>{
 for(let code=0;code<32;code++){
  const raw=String.fromCharCode(code),encoded='%'+code.toString(16).padStart(2,'0')
  for(const token of [raw,encoded])for(const value of [token+'city-dashboard','city'+token+'-dashboard','city-dashboard'+token]){
   assert.equal(fragmentId('#'+value),null,`C0 ${code}`)
   assert.equal(pageForFragment('#'+value),undefined)
  }
 }
})
test('DEL is rejected raw and percent encoded in every position',()=>{
 for(const token of [String.fromCharCode(127),'%7f','%7F'])for(const value of [token+'x','x'+token+'y','x'+token])assert.equal(fragmentId('#'+value),null)
})
test('Printable boundary and multilingual fragments retain original decoding',()=>{
 for(const id of [' ', '~', 'city-dashboard', 'Sakarya', 'şehir', 'Bevölkerung', '水', '🌱', String.fromCharCode(128)]){
  assert.equal(fragmentId('#'+id),id);assert.equal(fragmentId('#'+encodeURIComponent(id)),id)
 }
})
test('Fragments decode exactly once and malformed escapes remain rejected',()=>{
 assert.equal(fragmentId('#%2500'),'%00');assert.equal(fragmentId('#%257F'),'%7F')
 for(const hash of ['#%', '#%0', '#%GG', '#%C0%80', '#%ED%A0%80'])assert.equal(fragmentId(hash),null)
 assert.equal(pageForFragment('#city%2Ddashboard'),'overview')
 assert.equal(pageForFragment('#%2563ity-dashboard'),undefined)
})
