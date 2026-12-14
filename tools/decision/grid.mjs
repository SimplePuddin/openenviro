/** Dedicated worker solver for one homogeneous design day. Python remains the
 * independent reference and the large multi-source MILP path. No model calls. */
const require=(ok,msg)=>{if(!ok)throw Error(msg)}
const numeric=(v,max=1e12,min=0)=>{require(Number.isFinite(v)&&v>=min&&v<=max&&(!v||Math.abs(v)>=1e-12),'number');return v}
const integer=(v,max)=>{numeric(v,max,1);require(Number.isInteger(v),'integer')}
const close=(a,b)=>Math.abs(a-b)<=1e-10*Math.max(Math.abs(a),Math.abs(b),1e-9)
const id=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k)
const sum=xs=>xs.reduce((r,x)=>r+x,0)
const metrics=['feedKWh','exportKWh','lossKWh','gridKWh','waterM3','co2Kg','ch4Kg']
export const defaults=()=>({productTarget:0,availableProduct:1,co2Limit:null,netMinimum:null,waterLimit:null,productPrice:0,exportPrice:0})
function validate(d,l){
 require(d.schema==='oe-network/1'&&d.boundary==='wet mixed feed, inbound freight, facility to exit gate','boundary')
 require(['synthetic','declared'].includes(d.provenance.kind)&&typeof d.provenance.source==='string'&&d.provenance.source.trim(),'source')
 require(/^[A-Z]{3}$/.test(d.currency)&&d.loads.length===1&&d.loads[0].material==='mixed','single source')
 integer(d.days,366);integer(d.years,100);integer(d.priceYear,9999);numeric(d.realDiscount,1)
 for(const k of ['capexLimit','landfillExitLimitTDay','gridPrice','freightPrice','gridKgCO2e','freightKgCO2e','ch4Factor'])numeric(d[k])
 const load=d.loads[0],n=d.options.length
 require(n>=1&&n<=8&&new Set(d.options.map(f=>f.id)).size===n&&Object.keys(load.km).length===n,'option count')
 integer(load.lots,10000);numeric(d.lotTonnes,1e6,1e-6)
 for(const f of d.options){
  require(id(f.id)&&id(f.site)&&Array.isArray(f.accepts)&&Object.hasOwn(load.km,f.id),'identity')
  if(load.km[f.id]!==null)numeric(load.km[f.id],100000)
  for(const k of ['capacity','capex','fixed','variable','product','other',...metrics])numeric(f[k])
  require(f.capacity>0&&f.product+f.other<=1,'mass')
  require(close(f.feedKWh,f.exportKWh+f.lossKWh),'energy')
 }
 require(Object.keys(l).sort().join()===Object.keys(defaults()).sort().join(),'limits')
 numeric(l.productTarget,1);numeric(l.availableProduct,1)
 for(const k of ['co2Limit','netMinimum','waterLimit'])if(l[k]!==null)numeric(l[k],1e20,k==='netMinimum'?-1e20:0)
 numeric(l.exportPrice);numeric(l.productPrice)
 require(Array.isArray(d.stress)&&d.stress.length<=16,'stress')
 for(const s of d.stress){
  require(id(s.id)&&['gridPrice','gridKgCO2e','freightPrice','freightKgCO2e','realDiscount','ch4Factor'].includes(s.parameter),'stress factor')
  numeric(s.value,s.parameter==='realDiscount'?1:1e12)
 }
}
export function bindCity(input,summary,days,digest){
 const d=structuredClone(input)
 require(/^[a-f0-9]{64}$/.test(digest)&&d.loads.length===1,'project')
 d.days=days
 d.lotTonnes=summary.dailyGenerated/d.loads[0].lots
 require(d.lotTonnes>0,'zero feed')
 d.provenance.source=d.provenance.source.replace(/ \/ generated design day [0-9a-f]{64}$/,'')+' / generated design day '+digest
 return d
}
function money(d,l,plan){
 const q=plan.annualInventory
 const annualOpex=plan.operations+q.tonneKm*d.freightPrice+q.gridKWh*d.gridPrice
 const annualSales=q.exportKWh*l.exportPrice+plan.wetTDay.product*d.days*l.productPrice
 const annualKgCO2e=q.co2Kg+q.ch4Kg*d.ch4Factor+q.gridKWh*d.gridKgCO2e+q.tonneKm*d.freightKgCO2e
 let lcc=plan.capex,npCost=plan.capex
 for(let t=1;t<=d.years;t++){
  const disc=(1+d.realDiscount)**t
  lcc+=annualOpex/disc;npCost+=(annualOpex-annualSales)/disc
 }
 return {annualOpex,annualSales,annualKgCO2e,lcc,npCost,npv:-npCost}
}
export function assessGrid(d,l,x){
 const a=d.loads[0],q=d.lotTonnes,active=new Set(),sites=Object.create(null)
 require(x.length===d.options.length&&sum(x)===a.lots&&x.every(i=>Number.isSafeInteger(i)&&i>=0),'input conservation')
 let capex=0,operations=0,tkm=0,product=0,other=0,landfill=0
 const annualInventory=Object.fromEntries(metrics.map(k=>[k,0]))
 for(let j=0;j<x.length;j++){
  if(!x[j])continue
  const f=d.options[j],m=x[j]*q,km=a.km[f.id]
  if(km===null||!f.accepts.includes(a.material))return 'route'
  if(active.has(f.site))return 'site'
  active.add(f.site)
  if(m>f.capacity)return 'capacity'
  sites[f.id]=m;capex+=f.capex
  operations+=f.fixed+d.days*m*f.variable
  tkm+=m*km;product+=m*f.product;other+=m*f.other;landfill+=m*(1-(f.product+f.other))
  for(const k of metrics)annualInventory[k]+=d.days*m*f[k]
 }
 annualInventory.tonneKm=d.days*tkm
 const input=a.lots*q
 require(close(input,product+other+landfill),'mass balance')
 require(close(annualInventory.feedKWh,annualInventory.exportKWh+annualInventory.lossKWh),'energy balance')
 if(capex>d.capexLimit)return 'budget'
 if(landfill>d.landfillExitLimitTDay)return 'landfill'
 if(product>l.availableProduct*input)return 'composition'
 if(product<l.productTarget*input)return 'recycling'
 const annualNetKWh=annualInventory.exportKWh-annualInventory.gridKWh
 const p={lots:[x.slice()],sites,wetTDay:{input,product,other,landfill},capex,operations,annualInventory,annualNetKWh}
 Object.assign(p,money(d,l,p))
 if(l.co2Limit!==null&&p.annualKgCO2e>l.co2Limit)return 'climate'
 if(l.netMinimum!==null&&annualNetKWh<l.netMinimum)return 'power'
 if(l.waterLimit!==null&&annualInventory.waterM3>l.waterLimit)return 'water'
 return p
}
const vector=p=>[p.npCost,p.annualKgCO2e,-p.annualNetKWh]
function dominates(a,b){
 const av=vector(a),bv=vector(b)
 return av.every((v,i)=>v<=bv[i])&&av.some((v,i)=>v<bv[i])
}
async function fingerprint(value){
 const bytes=new TextEncoder().encode(JSON.stringify(value))
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
}
export async function solveGrid(input,limits=defaults()){
 const d=structuredClone(input),l=structuredClone(limits)
 validate(d,l)
 const n=d.options.length,N=d.loads[0].lots,x=Array(n).fill(0)
 let combinations=1
 for(let i=1;i<n;i++)combinations*=((N+i)/i)
 require(combinations<=20000.00001,'grid limit')
 let frontier=[],feasible=0,enumerated=0
 const rejected={}
 function visit(i,left){
  if(i!==n-1){
   for(let k=0;k<=left;k++){x[i]=k;visit(i+1,left-k)}
   return
  }
  x[i]=left;enumerated++
  const p=assessGrid(d,l,x)
  if(typeof p==='string'){rejected[p]=(rejected[p]??0)+1;return}
  feasible++
  if(frontier.some(old=>dominates(old,p)))return
  frontier=frontier.filter(old=>!dominates(p,old));frontier.push(p)
  require(frontier.length<=2000,'frontier limit')
 }
 visit(0,N)
 require(enumerated===Math.round(combinations),'incomplete grid')
 frontier.sort((a,b)=>a.npCost-b.npCost||a.annualKgCO2e-b.annualKgCO2e||b.annualNetKWh-a.annualNetKWh)
 for(const p of frontier){
  p.stress=d.stress.map(s=>{
   const change=money({...d,[s.parameter]:s.value},l,p)
   return {id:s.id,...change,deltaCost:change.npCost-p.npCost,deltaKgCO2e:change.annualKgCO2e-p.annualKgCO2e,
    violatesClimate:l.co2Limit!==null&&change.annualKgCO2e>l.co2Limit}
  })
 }
 const caseSha256=await fingerprint(['grid/2',d,l])
 return {schema:'oe-frontier/1',method:'worker-grid',caseSha256,assumptions:d,limits:l,status:feasible?'FEASIBLE':'INFEASIBLE',
  scope:'integer lots / constant annual design-day / single exit gate',complete:true,enumerated,feasible,frontier,rejected}
}

// The owner accepts settings and a proposed allocation, never a reported cost,
// emissions figure or optimum. Revalidate in O(options), including on cold load.
export function checkDesign(choice,run){
 const {config,limits,allocation}=choice
 const shape=(o,keys)=>require(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===keys.split(' ').sort().join('|')&&keys.split(' ').every(k=>Object.hasOwn(o,k)),'network fields')
 shape(config,'schema boundary provenance currency priceYear years days realDiscount lotTonnes capexLimit landfillExitLimitTDay gridPrice freightPrice gridKgCO2e freightKgCO2e ch4Factor loads options stress')
 shape(config.provenance,'kind source')
 require(Array.isArray(config.loads)&&config.loads.length===1&&Array.isArray(config.options)&&config.options.length<=8,'network')
 const load=config.loads[0]
 shape(load,'id material lots km')
 require(id(load.id)&&typeof config.currency==='string'&&config.provenance.source.length<=512,'load')
 for(const f of config.options){
  shape(f,'id site process accepts capacity capex fixed variable product other feedKWh exportKWh lossKWh gridKWh waterM3 co2Kg ch4Kg')
  require(typeof f.process==='string'&&/^[A-Za-z0-9 _-]{1,64}$/.test(f.process)&&Array.isArray(f.accepts)&&f.accepts.length===1&&f.accepts[0]==='mixed','process')
 }
 for(const x of config.stress)shape(x,'id parameter value')
 shape(limits,Object.keys(defaults()).join(' '))
 require(Object.keys(choice).sort().join()==='allocation,config,limits'&&Array.isArray(allocation),'design')
 require(JSON.stringify(choice).length<=10000&&typeof config.provenance.source==='string','size')
 const d=bindCity(config,run.replay.summary,run.document.parameters.daysInYear.value,run.digest)
 validate(d,limits)
 require(d.days===config.days&&d.lotTonnes===config.lotTonnes&&config.provenance.kind==='synthetic','basis')
 const result=assessGrid(d,limits,allocation)
 require(typeof result!=='string','infeasible')
 return result
}
