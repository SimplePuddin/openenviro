/** Presentation routes and exact mass-flow read models. No engineering solver changes. */
export type PageId='overview'|'scenario'|'population'|'waste'|'composition'|'fleet'|'compost'|'landfill'|'gas'|'water'|'mrf'|'ad'|'wte'|'academy'
export const PAGE_IDS:readonly PageId[]=['overview','scenario','population','waste','composition','fleet','compost','landfill','gas','mrf','ad','wte','water','academy']
const fragments:Record<string,PageId>={
 'oe-workspace-top':'overview','oe-policy-comparison':'overview','oe-workspace-title':'overview','city-dashboard':'overview','oe-engineering-labs':'overview','oe-material-flow':'overview',
 'city-scenario':'scenario','oe-unified-entry':'scenario','oe-guided-start':'scenario','scenario-manager':'scenario','scenario-comparison':'scenario','data-export':'scenario','oe-report-title':'scenario',
 'population-lab':'population','city-population-lab':'population','waste-lab':'waste','city-waste-lab':'waste',
 'waste-characterization':'composition','fleet-lab':'fleet','fleet-comparison':'fleet','compost-lab':'compost','landfill-lab':'landfill','oe-live-landfill-report':'landfill','gas-lab':'gas','water-lab':'water','mrf-lab':'mrf','ad-lab':'ad','wte-lab':'wte','thermal-lab':'wte',
 'engineering-academy':'academy','oe-ac-catalog':'academy','oe-ac-mission':'academy','oe-ac-profile':'academy',
}
export function fragmentId(hash:string):string|null {
 // Share fragments carry a local input snapshot; the receiving panel validates all bytes.
 if(hash.startsWith('#oe-share-v1.'))return 'scenario-manager'
 if(hash.startsWith('#oe-landfill-v1.'))return 'oe-live-landfill-report'
 if(hash.startsWith('#oe-policy-v1.')||hash.startsWith('#oe-policy-v2.'))return 'oe-policy-comparison'
 if(!hash.startsWith('#')||hash.length>512)return null
 try {
   const id=decodeURIComponent(hash.slice(1))
   if(!id)return null
   // Reject exactly C0 and DEL after decoding, without a control-character regex.
   for(let i=0;i<id.length;i++){
     const code=id.charCodeAt(i)
     if(code<32||code===127)return null
   }
   return id
 }catch{return null}
}
export function isPage(value:unknown):value is PageId{return typeof value==='string'&&PAGE_IDS.includes(value as PageId)}
export function pageForFragment(hash:string):PageId|undefined{const id=fragmentId(hash);return id&&Object.hasOwn(fragments,id)?fragments[id]:undefined}
export function pageTarget(page:PageId,connected:boolean):string{
 const ids:Record<PageId,string>={overview:'city-dashboard',scenario:'city-scenario',population:connected?'city-population-lab':'population-lab',waste:connected?'city-waste-lab':'waste-lab',composition:'waste-characterization',fleet:'fleet-lab',compost:'compost-lab',landfill:'landfill-lab',gas:'gas-lab',water:'water-lab',mrf:'mrf-lab',ad:'ad-lab',wte:'wte-lab',academy:'engineering-academy'}
 return ids[page]
}
export function workspaceMode(value:unknown):boolean{return value==='focused'}
export const WORKSPACE_MODE_KEY='openenviro.design.workspace.v1'
export type FlowRow={year:number;dailyGenerated:number;dailyRecycled:number;dailyResidual:number;dailyCompostFeed:number;dailyDirectLandfill:number;dailyCompostReject:number;dailyCompostRetained:number;dailyLandfill:number}
export type FlowKey='generated'|'recycled'|'residual'|'feed'|'direct'|'reject'|'retained'|'landfill'
export type FlowValues=Record<FlowKey,number>
export function flowValues(row:FlowRow):FlowValues|null{
 const v={generated:row.dailyGenerated,recycled:row.dailyRecycled,residual:row.dailyResidual,feed:row.dailyCompostFeed,direct:row.dailyDirectLandfill,reject:row.dailyCompostReject,retained:row.dailyCompostRetained,landfill:row.dailyLandfill}
 if(!Number.isInteger(row.year)||Object.values(v).some(n=>!Number.isFinite(n)||n<0))return null
 // Compare normalized sums to avoid overflow for otherwise finite extreme inputs.
 const max=Math.max(...Object.values(v))
 if(max===0)return v
 const same=(a:number,b:number,c:number)=>Math.abs(a/max-b/max-c/max)<=1e-10
 if(!same(v.generated,v.recycled,v.residual)||!same(v.residual,v.feed,v.direct)||!same(v.feed,v.reject,v.retained)||!same(v.landfill,v.direct,v.reject)||!same(v.generated,v.recycled,v.retained+v.landfill))return null
 return v
}
export function percentOfGenerated(value:number,total:number):number|null{if(!(total>0)||!Number.isFinite(total)||!Number.isFinite(value)||value<0)return null;const p=value/total*100;return Number.isFinite(p)?p:null}
export function selectedFlowRow<T extends {year:number}>(rows:readonly T[],year:number|null,designYear:number):T|undefined{return rows.find(r=>r.year===year)??rows.find(r=>r.year===designYear)??rows[0]}
export type FlowNode={key:FlowKey;x:number;y:number;height:number}
export type FlowLink={key:string;from:FlowKey;to:FlowKey;value:number;path:string}
export function sankeyLayout(v:FlowValues):{nodes:FlowNode[];links:FlowLink[]}{
 if(v.generated<=0)return {nodes:[],links:[]}
 const h=(key:FlowKey)=>v[key]/v.generated*132
 const nodes:FlowNode[]=[{key:'generated',x:32,y:64,height:h('generated')},{key:'recycled',x:248,y:40,height:h('recycled')},{key:'residual',x:248,y:78+h('recycled'),height:h('residual')},{key:'feed',x:464,y:78+h('recycled'),height:h('feed')},{key:'direct',x:464,y:112+h('recycled')+h('feed'),height:h('direct')},{key:'retained',x:680,y:78+h('recycled'),height:h('retained')},{key:'landfill',x:680,y:112+h('recycled')+h('retained'),height:h('landfill')}]
 const node=(key:FlowKey)=>nodes.find(n=>n.key===key)!
 const edges:{from:FlowKey;to:FlowKey;key:FlowKey;offsetFrom:number;offsetTo:number}[]=[
 {from:'generated',to:'recycled',key:'recycled',offsetFrom:0,offsetTo:0},{from:'generated',to:'residual',key:'residual',offsetFrom:h('recycled'),offsetTo:0},
 {from:'residual',to:'feed',key:'feed',offsetFrom:0,offsetTo:0},{from:'residual',to:'direct',key:'direct',offsetFrom:h('feed'),offsetTo:0},
 {from:'feed',to:'retained',key:'retained',offsetFrom:0,offsetTo:0},{from:'feed',to:'landfill',key:'reject',offsetFrom:h('retained'),offsetTo:0},{from:'direct',to:'landfill',key:'direct',offsetFrom:0,offsetTo:h('reject')},
 ]
 const links=edges.filter(e=>v[e.key]>0).map(e=>{const a=node(e.from),b=node(e.to),x=a.x+14,z=b.x,y=a.y+e.offsetFrom,w=b.y+e.offsetTo,t=h(e.key),mid=(x+z)/2;return {key:e.from+'-'+e.to,from:e.from,to:e.to,value:v[e.key],path:`M${x},${y} C${mid},${y} ${mid},${w} ${z},${w} L${z},${w+t} C${mid},${w+t} ${mid},${y+t} ${x},${y+t} Z`}})
 return {nodes,links}
}
