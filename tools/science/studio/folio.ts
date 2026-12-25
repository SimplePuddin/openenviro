// Similar triangles give an independent integral of the positive part of linear heights.
import {readFileSync} from 'node:fs'
type Task={s:{length:string,width:string,grid:string[],floor:string,error:string,allowance:string},
           cap:string,cells:string,space:number,rho:number,cover:number,years:[number,number,number][]}
const {s,space,cap,cells,rho,cover,years}:Task=JSON.parse(readFileSync(0,'utf8'))
const area=Number(s.length)*Number(s.width), height=space/area
function meanAbove(triple:number[]){
  const [a,b,c]=triple.sort((x,y)=>x-y)
  if(c<=0)return 0
  if(a>=0)return (a+b+c)/3
  if(b<=0)return c/3*(c/(c-a))*(c/(c-b))
  return (a+b+c)/3-a/3*(a/(a-b))*(a/(a-c))
}
function integrate(delta:number){
  const z=s.grid.map(v=>Number(v)-Number(s.floor)+delta)
  let cut=0,fill=0,net=0
  for(const [a,b,c] of [[0,1,4],[0,3,4],[1,2,5],[1,4,5],[3,4,7],[3,6,7],[4,5,8],[4,7,8]]){
    const h=[z[a],z[b],z[c]]
    cut+=meanAbove(h.slice())*area/8
    fill+=meanAbove(h.map(v=>-v))*area/8
    net+=(z[a]+z[b]+z[c])*area/24
  }
  return {cut,fill,net}
}
const earth=s.grid.includes('?')?null:{nominal:integrate(0),low:integrate(-Number(s.error)),high:integrate(Number(s.error))}
let remaining=space-area*Number(cap),soil=0,liner=0,occupied=0
const ledger=years.map(([mass,added,seal])=>{
  const volume=mass/rho, daily=volume*cover/100
  remaining-=volume+daily
  soil+=daily+seal
  liner+=added
  occupied+=volume+daily+seal
  return {remaining,soil,order:liner*(1+Number(s.allowance)/100),occupied}
})
console.log(JSON.stringify({area,height,pitch:Number(s.length)/Number(cells),cellArea:area/Number(cells),earth,years:ledger}))
