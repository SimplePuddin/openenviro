// Independent, bounded Bellman-Ford projection from source features and dated tonnes.
import {readFileSync} from 'node:fs'
type Road={role:string,start:string,end:string,length:number,minutes:number}
type Settings={geo:{profile:{distanceUnit:string,payloadUnit:string},features:{id:string,properties:Road}[]},
               close:string,since:string} & Record<string,unknown>
type Load={year:number,local:number,outside:number}
type Leg={m:number,t:number,ids:string}
const raw=readFileSync(0)
if(raw.length>1048576)throw Error('size')
const {s,loads,origin,external}:{s:Settings,loads:Load[],origin:string,external:string}=JSON.parse(raw.toString())
const roads=s.geo.features.filter(f=>f.properties.role==='road')
const places=loads.some(x=>x.local>0)?s.geo.features.filter(f=>f.properties.role==='site').map(f=>f.id):['-']
const n=(key:string)=>Number(s[key])
const kg=Math.round(n('payload')*(s.geo.profile.payloadUnit==='kg'?1:1000))
function search(from:string,skip:string){
  const dist=new Map<string,Leg>([[from,{m:0,t:0,ids:''}]])
  for(let i=1;i<24;i++){
    let changed=false
    for(const {id,properties:e} of roads){
      const start=dist.get(e.start)
      if(!start||id===skip)continue
      const m=start.m+Math.round(e.length*(s.geo.profile.distanceUnit==='m'?1:1000))
      const t=start.t+e.minutes,ids=start.ids+id+'/'
      const prev=dist.get(e.end)
      if(!prev||m<prev.m||m===prev.m&&(t<prev.t||t===prev.t&&ids<prev.ids)){
        dist.set(e.end,{m,t,ids})
        changed=true
      }
    }
    if(!changed)break
  }
  return dist
}
function task(load:number,where:string,closed:string){
  if(!load)return {status:'idle',trips:0,vehicles:0,loadedKm:0,emptyKm:0,hours:0,litres:0,
    fuel:0,labour:0,upkeep:0,fixed:0,euros:0,kg:0}
  const a=search(origin,closed).get(where),b=search(where,closed).get(origin)
  if(!a||!b)return {status:!a?'out':'back'}
  const minutes=n('service')+a.t+b.t
  const daily=Math.floor(n('shift')/minutes)
  if(daily<1)return {status:'shift',minutes}
  const [whole,frac='']=load.toString().split(/[eE]/)[0].split('.')
  const power=Number(load.toString().split(/[eE]/)[1]??0)-frac.length+3
  const mass=BigInt(whole+frac)*10n**BigInt(Math.max(power,0))
  const payload=BigInt(kg)*10n**BigInt(Math.max(-power,0))
  const trips=Number((mass+payload-1n)/payload)
  const vehicles=Math.ceil(Math.ceil(trips/daily)/n('days'))
  const hours=trips*minutes/60,loadedKm=a.m*trips/1000,emptyKm=b.m*trips/1000
  const litres=trips*(a.m*n('loaded')+b.m*n('empty'))/100000
  const fuel=litres*n('price'),fixed=n('fixed')*vehicles,labour=n('hourly')*hours
  const upkeep=trips*(a.m+b.m)*n('maintenance')/1000
  return {status:'ok',trips,vehicles,minutes,daily,hours,loadedKm,emptyKm,litres,fuel,labour,upkeep,
    fixed,kg:n('factor')*litres,euros:fixed+labour+fuel+upkeep}
}
const result:Record<string,Record<string,unknown>>={}
for(const mode of ['open','closed']){
  result[mode]={}
  for(const key of places)result[mode][key]=loads.map(({year,local,outside})=>{
    const closure=mode==='closed'&&year>=n('since')?s.close:''
    const localTrip=task(local,key,closure),outsideTrip=task(outside,external,closure)
    const faults:string[]=[]
    if(localTrip.vehicles===undefined)faults.push('local-'+localTrip.status)
    if(outsideTrip.vehicles===undefined)faults.push('outside-'+outsideTrip.status)
    if(!faults.length&&localTrip.vehicles!+outsideTrip.vehicles!>n('fleet'))faults.push('fleet')
    return {year,localTrip,outsideTrip,faults}
  })
}
process.stdout.write(JSON.stringify(result))
