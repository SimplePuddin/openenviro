// Independently expand unordered equipment pairs, then project each year from installed stock.
import {readFileSync} from 'node:fs'
type Settings = {opening:string, switch:string, rates:Record<string,string>}
const raw=readFileSync(0)
if(raw.length>1024*1024)throw Error('schedule size')
const {loads,first,settings}:{loads:number[],first:number,settings:Settings}=JSON.parse(raw.toString())
const r=Object.fromEntries(Object.entries(settings.rates).map(([k,v])=>[k,Number(v)]))
const options=[0,...new Set([first,Number(settings.opening),first+loads.indexOf(Math.max(...loads))])]
const results:Record<string,unknown>={}
for(const left of options)for(const right of options){
  if(left>right)continue
  const orders=[left,right].filter(Boolean)
  for(const share of [0,50,100]){
    results[orders.join(',')+'/'+share]=loads.map((need,i)=>{
      const year=first+i
      const units=orders.filter(y=>y<=year).length,added=orders.filter(y=>y===year).length
      const available=r.module*units
      const short=Math.max(need-available-r.outside,0)
      const outside=Math.max(0,Math.min(r.outside,Math.max(need-available,need*(100-share)/100)))
      const local=Math.max(0,need-short-outside)
      const retire=i===loads.length-1?r.retire*units:0
      const fixed=units*r.fixed,capex=added*r.build
      const common=retire+fixed+local*r.local
      const cost=(name:string)=>common+outside*r[year<Number(settings.switch)?'base':name]
      const base=cost('base'),stress=cost('stress'),check=cost('check')
      const pv=(amount:number)=>(amount+capex*(1+r.discount/100))/(1+r.discount/100)**(i+1)
      const kg=outside*r.otherFactor+local*r.ownFactor+added*r.embodied
      return {year,need,units,added,local,outside,short,capex,fixed,retire,base,stress,check,
              pvBase:pv(base),pvStress:pv(stress),pvCheck:pv(check),kg}
    })
  }
}
process.stdout.write(JSON.stringify(results))
