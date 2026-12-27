/** One annual substream of the city. Transfers preserve the declared material.
 * A port is the pair (direction, material). No implicit relabelling or disposal. */
import {evaluate as shared} from './link_plan.mjs'
export const version='oe-facility-map/1'
export const materials=['dry','organic','residual','mixed','unspecified']
export const multiVersion='oe-facility-map/2'
export const isMap=p=>p?.schema===version||p?.schema===multiVersion
export const roles=['source','transfer','separator','receiver']
export const feeds=['mixed','dry','organic']
// A physical separation declaration, never a yield prediction. Residual is mandatory.
export const fractions=material=>material==='mixed'?['dry','organic','residual']:[material,'residual']
export const basisFor=(p,ctx)=>p.schema===multiVersion?ctx.studyBasis??ctx.basis:ctx.basis
export const outdated=(p,ctx)=>p.year!==ctx.year||p.basis!==basisFor(p,ctx)
export function takeoff(ctx){
  const grams=Math.round(ctx.lineFeed*1e6)
  if(!Number.isSafeInteger(grams)||grams<=0||grams>999999999999999||grams/1e6!==ctx.lineFeed)return null
  return tonnes(grams)
}
export const schemaFor=nodes=>nodes.some(n=>n.role==='separator')?multiVersion:version
export function outlets(n){
  if(n.role==='receiver')return []
  if(n.role==='separator')return n.outputs
  return [{id:'out',material:n.material}]
}
export const MAX_NODES=24, MAX_ROUTES=64
const check=(ok,why)=>{if(!ok)throw Error(why)}
const same=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const text=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(v)
const tag=s=>typeof s==='string'&&s.length===1&&/[A-X]/.test(s)
export const canonical=value=>JSON.stringify(value,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)
export const route=(from,to,tonnes,output='out')=>({from,output,to,input:'in',tonnes})
export function facility(id,role,material,name='',value='',rate=''){
  const base={id,role,material,name,value,unit:'t/y'}
  if(role==='separator')return {...base,outputs:fractions(material).map(id=>({id,material:id,tonnes:''}))}
  return role==='receiver'?{...base,rate}:base
}
export function empty(ctx){
  return {schema:version,basis:ctx.basis,year:ctx.year,days:'',origin:'ASSUMPTION',source:'',nodes:[],edges:[]}
}
export function example(ctx){
  return {...empty(ctx),days:'300',origin:'SYNTHETIC',source:'OE · P1.4 / '+ctx.year,nodes:[
    {...facility('A','source','dry','Kuzey','1000'),unit:'kg/d'},
    facility('B','source','dry','Merkez','200'),
    facility('C','source','organic','Pazar','50'),
    facility('D','transfer','dry','Aktarma','500'),
    facility('E','receiver','dry','Batı','300','38'),
    facility('F','receiver','dry','Doğu','200','38'),
    facility('G','receiver','organic','Biyopark','50','44')
  ],edges:[route('A','D','300'),route('B','D','200'),route('D','E','300'),route('D','F','200'),route('C','G','50')]}
}
export function separationExample(ctx){
  const p=example(ctx)
  p.schema=multiVersion
  p.basis=basisFor(p,ctx)
  p.source='OE · P1.5 / '+ctx.year
  p.nodes[0].material=p.nodes[1].material='mixed'
  p.nodes[3]=facility('D','separator','mixed','Ayırma','500')
  for(const [i,v] of ['300','150','50'].entries())p.nodes[3].outputs[i].tonnes=v
  p.nodes[5]=facility('F','receiver','residual','Bakiye','50','62')
  p.nodes[6].value='200'
  p.edges.splice(2,3,route('D','E','300','dry'),route('D','G','150','organic'),
    route('D','F','50','residual'),route('C','G','50'))
  return p
}
// The draft allows partial numeric strings. No reports, tickets or style data are accepted.
export function shape(p){
  check(same(p,['schema','year','basis','days','origin','source','nodes','edges'])&&isMap(p),'shape')
  check(typeof p.basis==='string'&&p.basis.length===64&&/^[a-f0-9]+$/.test(p.basis)&&
    Number.isInteger(p.year)&&p.year>=1&&p.year<=9999,'basis')
  check(text(p.source,100)&&text(p.days,17)&&['SYNTHETIC','ASSUMPTION'].includes(p.origin),'source')
  check(Array.isArray(p.nodes)&&p.nodes.length<=MAX_NODES&&Array.isArray(p.edges)&&p.edges.length<=MAX_ROUTES,'size')
  check(p.schema===schemaFor(p.nodes),'shape')
  const ids=new Set()
  let linked=false
  for(const n of p.nodes){
    const terminal=n?.role==='receiver',split=n?.role==='separator'
    const external=n?.role==='source'&&Object.hasOwn(n,'feedRef')
    check(same(n,['id','role','material','name','value','unit',...(terminal?['rate']:split?['outputs']:external?['feedRef']:[])])&&tag(n.id)&&!ids.has(n.id),'node')
    if(external){
      check(!linked&&p.schema===multiVersion&&n.feedRef==='flow.feed'&&n.material==='mixed'&&n.unit==='t/y','port')
      linked=true
    }
    if(split){
      const types=fractions(n.material)
      check(feeds.includes(n.material)&&Array.isArray(n.outputs)&&n.outputs.length===types.length&&
        types.every((k,i)=>{
          const port=n.outputs[i]
          return same(port,['id','material','tonnes'])&&port.id===k&&port.material===k&&text(port.tonnes,17)
        }),'port')
    }
    ids.add(n.id)
    check(roles.includes(n.role)&&materials.includes(n.material)&&text(n.name,100)&&text(n.value,17)&&
      (!terminal||text(n.rate,17))&&(n.unit==='t/y'||n.role==='source'&&n.unit==='kg/d'),'node')
  }
  const seen=[]
  for(const e of p.edges){
    check(same(e,['from','output','to','input','tonnes'])&&typeof e.output==='string'&&e.input==='in'&&text(e.tonnes,17),'port')
    const why=compatible({nodes:p.nodes,edges:seen},e.from,e.to,null,e.output)
    check(!why,why)
    seen.push(e)
  }
}
export function compatible(p,from,to,skip=null,output=skip?.output??'out'){
  const a=p.nodes.find(n=>n.id===from),b=p.nodes.find(n=>n.id===to)
  if(!a||!b||a.role==='receiver'||b.role==='source')return 'port'
  const port=outlets(a).find(v=>v.id===output)
  if(!port)return 'port'
  if(port.material!==b.material)return 'material'
  const edges=p.edges.filter(e=>e!==skip)
  if(edges.some(e=>e.from===from&&e.output===output&&e.to===to))return 'duplicate'
  if(edges.length>=MAX_ROUTES)return 'size'
  const stack=[to],seen=new Set()
  while(stack.length){
    const at=stack.pop()
    if(at===from)return 'cycle'
    if(seen.has(at))continue
    seen.add(at)
    for(const e of edges)if(e.from===at)stack.push(e.to)
  }
  return ''
}
function integer(v,d){
  if(typeof v!=='string'||v.length>17||!/^(0|[1-9][0-9]{0,8})([.,][0-9]+)?$/.test(v)||/\s/.test(v))return null
  const [a,b='']=v.split(/[.,]/)
  return b.length<=d?BigInt(a+b.padEnd(d,'0')):null
}
export const tonnes=g=>(BigInt(g)/1000000n).toString()+String(BigInt(g)%1000000n).padStart(6,'0').replace(/^/,'.').replace(/0+$/,'').replace(/\.$/,'')
export function inspect(p,ctx){
  shape(p)
  const rows={},issues=[],names=new Set(),ports={}
  const issue=(code,id='',field='',grams=0n)=>issues.push({code,id,field,grams:Number(grams)})
  const days=integer(p.days,0)
  if(outdated(p,ctx))issue('stale')
  if(!days||days>366n||days>ctx.days)issue('days','','days')
  if(!p.source.trim())issue('source','','source')
  if(!p.nodes.some(n=>n.role==='source')||!p.nodes.some(n=>n.role==='receiver'))issue('pair')
  let total=0n,terminal=0n,weighted=0n
  for(const n of p.nodes){
    const {id,role,unit}=n
    const name=n.name.normalize('NFC').trim().toLowerCase()
    if(!name||names.has(name))issue('name',id,'name')
    names.add(name)
    if(n.feedRef&&!ctx.historical&&n.value!==takeoff(ctx))issue('feedChanged',id,'value')
    const daily=unit==='kg/d'
    let value=integer(n.value,daily?3:6)
    if(daily&&value!==null)value=days&&days<=366n?value*days:null
    if(!value||value>999999999999999n){issue('value',id,'value');value=null}
    const rate=role==='receiver'?integer(n.rate,2):0n
    if(rate===null)issue('rate',id,'rate')
    rows[id]={input:0n,output:0n,limit:value,rate}
    if(role==='separator'){
      ports[id]={}
      for(const port of n.outputs){
        const target=integer(port.tonnes,6)
        if(!target)issue('declare',id,'port-'+port.id)
        ports[id][port.id]={target,assigned:0n}
      }
    }
  }
  for(const [i,e] of p.edges.entries()){
    const g=integer(e.tonnes,6)
    if(!g){issue('amount',e.from,'edge-'+i);continue}
    rows[e.from].output+=g
    if(ports[e.from])ports[e.from][e.output].assigned+=g
    rows[e.to].input+=g
  }
  for(const {id,role} of p.nodes){
    const {input,output,limit,rate}=rows[id]
    if(role==='source')total+=limit??0n
    else {
      if(!input)issue('incoming',id)
      if(limit&&input>limit)issue('capacity',id,'value',input-limit)
    }
    if(role==='receiver'){terminal+=input;weighted+=input*(rate??0n)}
    else if(role==='separator'){
      let sum=0n,complete=true
      for(const [k,port] of Object.entries(ports[id])){
        const {target,assigned}=port
        if(target){
          sum+=target
          if(assigned!==target)issue(assigned>target?'portExcess':'portMissing',id,'port-'+k,
            assigned>target?assigned-target:target-assigned)
        }else complete=false
        ports[id][k]={target:target?Number(target):null,assigned:Number(assigned)}
      }
      if(complete&&sum!==input)issue('splitMass',id,'port-'+Object.keys(ports[id])[0],sum>input?sum-input:input-sum)
    }
    else {
      const available=role==='source'?limit:input
      if(available!==null&&output!==available)issue(output>available?'double':'remaining',id,'',
        output>available?output-available:available-output)
    }
    if(input>BigInt(Number.MAX_SAFE_INTEGER)||output>BigInt(Number.MAX_SAFE_INTEGER))issue('range',id)
    rows[id]={input:Number(input),output:Number(output),limit:limit===null?null:Number(limit)}
  }
  const cents=(weighted+500000n)/1000000n
  if(total>999999999999999n||terminal>999999999999999n||cents>9007199254740991n)issue('range')
  if(!Number.isFinite(ctx.generated)||Number(total)/1e6>ctx.generated)issue('supply')
  if(!issues.length)check(terminal===total&&total>0n,'balance')
  return {issues,rows,...(p.schema===multiVersion?{ports}:{}),revision:ctx.revision,year:p.year,total:Number(total),terminal:Number(terminal),
    reason:issues[0]?.code||'',cents:issues.length?null:Number(cents)}
}
// Only a complete result is projected. The core V1 reader independently checks daily totals.
export function daily(p,r){
  check(!r.reason&&r.cents!==null,'blocked')
  const source={kind:p.origin,citation:p.source}
  const kg=g=>g/1000/Number(p.days)
  const nodes=[],routes=[]
  for(const n of p.nodes){
    const {id,role}=n,{input,limit}=r.rows[id]
    const feed=role==='source',sink=role==='receiver',plant=role==='transfer'||role==='separator'
    nodes.push({id,kind:feed?'source':sink?'sink':'facility',externalKgPerDay:feed?kg(limit):0,
      externalStreamId:feed?'stream-'+id:null,externalSource:feed?source:null,
      maxIncomingKgPerDay:plant?kg(limit):null,capacitySource:plant?source:null,
      outputs:outlets(n).map(port=>({id:port.id,kgPerDay:kg(role==='separator'?
        r.ports[id][port.id].target:feed?limit:input)})),source})
  }
  for(const e of p.edges)routes.push({fromNode:e.from,fromPort:e.output,toNode:e.to,kgPerDay:kg(Number(integer(e.tonnes,6)))})
  return {schemaVersion:'openenviro-facility-network-v1',nodes,routes}
}
// Only approved allocations can be lifted. Old declarations make no material claim.
export function lift(old,ctx){
  const r=shared(old,ctx)
  check(!r.reason,'stale')
  const p={...empty(ctx),days:old.days,source:old.source,origin:old.origin}
  for(const a of old.outputs){
    const row=r.parts.find(n=>n.id===a.id)
    if(!row.tonnes)continue
    p.nodes.push({...facility(a.id,'source','unspecified',a.name,a.value),unit:a.unit})
    if(row.assigned)p.edges.push(route(a.id,'R',a.offer))
    if(row.second)p.edges.push(route(a.id,'S',old.secondary.offers[a.id]))
    if(row.other)p.edges.push(route(a.id,'T',tonnes(Math.round(row.other*1e6))))
  }
  if(r.assigned)p.nodes.push(facility('R','receiver','unspecified',old.receiver.name,old.capacity,old.rate))
  if(r.secondary)p.nodes.push(facility('S','receiver','unspecified',old.secondary.name,old.secondary.capacity,old.secondary.rate))
  if(r.other){
    let name='Other'
    while(p.nodes.some(n=>n.name.trim().toLowerCase()===name.toLowerCase()))name+='*'
    // Old alternative had no stated capacity. Require a declaration before approval.
    p.nodes.push(facility('T','receiver','unspecified',name,'',old.alternative))
  }
  shape(p)
  return p
}

// Convert only when the new representation preserves every gram.
export function convertSupply(n,calendar){
  if(n.role!=='source'||n.feedRef)return null
  const days=integer(calendar,0)
  if(!days||days>366n)return null
  const kg=n.unit==='kg/d'
  const raw=integer(n.value,kg?3:6)
  if(!raw)return null
  const annual=kg?raw*days:raw
  if(annual>999999999999999n||annual%days)return null
  const value=kg?tonnes(annual):tonnes((annual/days)*1000n)
  return integer(value,kg?6:3)?{value,unit:kg?'t/y':'kg/d'}:null
}
