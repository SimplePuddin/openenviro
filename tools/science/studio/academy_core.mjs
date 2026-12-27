// Integer inputs, exact tenths for teaching volumes, fixed edition for saved attempts.
export const acVersion='oe-academy/1'
export const acUnits=[['t','kg'],['t','kg'],['m³','L'],['t','kg'],['EUR','kEUR'],['full','reserve']]
export const acTypes=['G ağı|G network|Netz G','Ayırma|Sorting|Sortierung','Hücre|Cell|Zelle']
export const acTasks=[
 'Ortak alıcıya giden akış|Shared receiver flow|Strom zum gemeinsamen Ziel',
 'Optik ayırıcıda kazanım|Optical recovery|Optische Rückgewinnung',
 'Örtüden sonra kalan hacim|Space after final cover|Volumen nach Abdeckung',
 'Alıcısız ürün akışı|Product without a buyer|Produkt ohne Abnehmer',
 'Sözleşme kaybının maliyeti|Cost of losing a buyer|Kosten des Vertragsverlusts',
 'Rezerv ve fiziksel sınır|Reserve and physical limit|Reserve und Platzgrenze']
export const acNames=[
 'C kaynağı · t/yıl|Source C · t/y|Quelle C · t/a',
 'Yakalama · %|Recovery · %|Erfassung · %',
 'Dolgu yüksekliği · m|Fill height · m|Füllhöhe · m']
export function acNeed(v){if(!v)throw Error('invalid')}
export const acInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max
export const acTopic=id=>id<3?id:3+(id-3)%3
export const acCase=id=>Math.floor((id-3)/3)
const acDefaults=[[500,300,50,50,200],[300,260,80],[40,24,5,5]]
export function acValid(k,a){
 if(!Array.isArray(a)||!acInt(k,0,2)||a.length!==acDefaults[k].length||!a.every(x=>acInt(x,1,9999)))return false
 const [b,c,d,e,f]=a
 if(k===0)return b>c+d&&b-c-d+e<=f
 if(k===1)return d<=100&&c<=b
 return d<=100&&e<10*d
}
export function acGenerate(k,seed){
 acNeed(acInt(k,0,2)&&acInt(seed,0,99999999))
 if(!seed)return {inputs:acDefaults[k].slice(),excluded:0}
 let state=(seed+101*k)>>>0
 const draw=(min,count)=>{
   state=(Math.imul(state,1664525)+1013904223)>>>0
   return min+((state>>>8)%count)
 }
 for(let excluded=0;excluded<128;excluded++){
   const inputs=k===0?[draw(32,45)*10,draw(13,30)*10,draw(2,10)*10,draw(1,15)*10,draw(12,38)*10]:
     k===1?[draw(15,40)*10,draw(10,35)*10,draw(40,75)]:[draw(10,61),draw(10,31),draw(1,12),draw(2,20)]
   if(acValid(k,inputs))return {inputs,excluded}
 }
 throw Error('unsolved')
}
export const acControl=k=>k===0?3:2
export function acValues(k,seed,param){
 const {inputs,excluded}=acGenerate(k,seed)
 if(param!==null)inputs[acControl(k)]=param
 acNeed(acValid(k,inputs))
 return {inputs,excluded}
}
export function acValue(k,a){
 acNeed(acValid(k,a))
 const [b,c,d,e]=a
 if(k===0)return b-c-d+e
 if(k===1)return c*d/100
 return b*c*(10*d-e)/10
}
export function acProblem(course,id,seed=0,param=null){
 acNeed(acInt(id,0,11))
 const k=acTopic(id),units=acUnits[k]
 if(k<3){
   const {inputs,excluded}=acValues(k,seed,param)
   const [b,c,d,e]=inputs
   const expected=acValue(k,inputs)
   const mistaken=k===0?b-c-d:k===1?b*d/100:b*c*d
   return {id,k,units,expected,mistaken,inputs,excluded,seed,param}
 }
 acNeed(seed===0&&param===null)
 const study=course.series[acCase(id)]
 const row=study.rows.find(q=>q.year===study.start)
 const first=study.rows.find(q=>q.after.net===null).year
 const reserve=study.rows.find(q=>q.after.designMargin<0).year
 const expected=[row.after.returned,row.change,first][k-3]
 const mistaken=[row.after.returned-262.5,row.extraHaul+row.extraDisposal,reserve][k-3]
 return {id,k,seed,param,units,expected,mistaken,row,study,first,reserve}
}
export function acGrade(p,x,u){
 acNeed(typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1e9&&/^(0|[1-9][0-9]{0,9})([.][0-9]{1,4})?$/.test(String(x)))
 acNeed(acInt(u,0,1)&&(p.k!==5||acInt(x,2031,2050)))
 if(u!==0)return p.k===5?'reserve':'unit'
 if(x===p.expected)return 'ok'
 if(x===p.mistaken)return ['missingC','bypass','cover','screen','sale','reserve'][p.k]
 if(p.k!==5&&(x===p.expected*1000||x*1000===p.expected))return 'factor'
 return 'retry'
}
export function acReadNumber(raw){
 acNeed(typeof raw==='string'&&/^(0|[1-9][0-9]{0,9})([.,][0-9]{1,4})?$/.test(raw.trim()))
 return Number(raw.trim().replace(',','.'))
}
export function acCheckAttempt(course,a){
 acNeed(Array.isArray(a)&&a.length===5)
 const [id,seed,param,x,u]=a
 return acGrade(acProblem(course,id,seed,param),x,u)
}
export async function acDigest(text){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
 return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')
}
export async function acPack(format,edition,attempts){
 const body={format,edition,attempts}
 return JSON.stringify({...body,sha256:await acDigest(JSON.stringify(body))})+'\n'
}
export async function acLoad(course,bytes){
 acNeed(bytes.byteLength>0&&bytes.byteLength<=32768)
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
 const {format,edition,attempts}=JSON.parse(text)
 acNeed(Array.isArray(attempts)&&attempts.length<=300)
 const legacy=format==='oe-compost-progress/1'
 acNeed(legacy?bytes.byteLength<=8192&&edition===course.prior&&attempts.length<=54:
   format==='oe-academy-progress/1'&&edition===course.edition)
 const counts=Array(9).fill(0)
 const history=attempts.map(r=>{
   let a=r
   if(legacy){
     acNeed(Array.isArray(r)&&r.length===4&&acInt(r[0],0,2)&&acInt(r[1],0,2))
     const j=r[0]*3+r[1]
     acNeed(++counts[j]<=6)
     a=[j+3,0,null,r[2],r[3]]
   }
   acCheckAttempt(course,a)
   return a
 })
 acNeed(text===await acPack(format,edition,attempts))
 return {legacy,history}
}
// Only this explicit data dictionary may enter the student document.
export function acPublic(p){
 acNeed(p.k>=0&&p.k<3&&acValid(p.k,p.inputs))
 return {format:'oe-academy-task/1',template:p.k,inputs:p.inputs.slice(),unit:p.units[0]}
}
export function acPilot(group,experience,mode,consented,started){
 acNeed(['student','engineer'].includes(group)&&['first','some','regular'].includes(experience))
 acNeed(['rehearsal','observation'].includes(mode)&&consented===true&&Number.isFinite(started)&&started>=0)
 return {group,experience,mode,consented,started,assistance:false,records:[]}
}
export function acObserve(s,now,v){
 acNeed(s.consented&&s.records.length<20&&Number.isFinite(now)&&now>=s.started)
 const totalSeconds=Math.floor((now-s.started)/1000)
 const prior=s.records.at(-1)?.totalSeconds??0
 acNeed(acInt(totalSeconds,prior,86400)&&acInt(v.actions,1,999)&&acInt(v.entries,0,999)&&acInt(v.errors,0,999))
 for(const key of ['source','recovered','completed','reserve'])acNeed(typeof v[key]==='boolean')
 const ok=v.completed&&v.recovered&&v.source&&(s.group!=='engineer'||v.reserve)
 const item={attempt:s.records.length+1,first:s.records.length===0,totalSeconds,seconds:totalSeconds-prior,
   assisted:s.assistance,actionsToExample:v.actions,repeatedEntries:v.entries,errors:v.errors,
   foundSource:v.source,restored:v.recovered,coreComplete:v.completed,reserveDistinguished:s.group==='engineer'?v.reserve:null,success:ok,
   independent:ok&&!s.assistance,withinTime:totalSeconds-prior<=300,withinActions:v.actions<=3}
 s.records.push(item)
 return item
}
export function acObservation(s,approved){
 acNeed(s?.consented===true&&approved===true&&s.records.length>0)
 return {format:'oe-academy-pilot/1',group:s.group,experience:s.experience,mode:s.mode,consent:true,
  task:'APEX-COMPOST-2031',externalAcceptance:false,records:s.records.map(x=>({...x}))}
}
