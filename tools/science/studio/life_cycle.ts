// Independent physical extraction and characterization for oe-life-cycle/1.
import {readFileSync} from 'node:fs'
type Metrics = Record<string, number>
type City = {year:number, ad:Metrics, material:Metrics, thermal:Metrics}
type Site = {year:number,gas:Metrics,water:Metrics,electric:Metrics,heat:Metrics,
             linerAdded:number,capAdded:number,dailyCover:number,placed:number,allOpen:number}
type Settings = {boundary:string,allocation:string,switch:string,share:string,factors:Record<string,string>}
const data=readFileSync(0)
if(data.length>8*1024*1024)throw Error('inventory bound')
const {network,years,settings:s}:{network:City[],years:Site[],settings:Settings}=JSON.parse(data.toString())
const results=years.map((y,i)=>{
  const c=network[i],b=c?.thermal,m=c?.material,g=c?.ad
  const flows:Record<string,(number|null)[]>={}
  const add=(name:string,amount:number,key='',part='memo')=>{
    const use=part==='direct'||s.boundary==='supply'&&(part==='supply'||part==='credit'&&s.allocation==='substitute')
    const q=use?(part==='credit'?amount*Number(s.share)/100:amount):0
    function apply(code:string){
      if(!use)return null
      if(q===0)return 0
      if(s.factors[code]==='')return null
      return q*Number(s.factors[code])*(part==='credit'?-1:1)
    }
    if(!Number.isFinite(amount)||amount<0||Object.hasOwn(flows,name))throw Error(name)
    flows[name]=[amount,q,apply(key==='grid'&&y.year>=+s.switch?'later':key),apply(key)]
  }
  add('adGas',g?g.fugitive+g.slip:0,'methane','direct')
  add('siteGas',y.gas.fugitive+y.gas.slip,'methane','direct')
  add('stack',b?b.fossil*1000:0,'fossil','direct')
  add('windrow',m?.compost??0,'compost','direct')
  add('imports',Math.max(0,y.electric.demand-y.electric.supply),'grid','supply')
  add('fuel',Math.max(0,y.heat.demand-y.heat.supply),'heat','supply')
  add('reagent',b?.lime??0,'lime','supply')
  add('lining',y.linerAdded,'liner','supply')
  add('soil',y.capAdded+y.dailyCover,'cover','supply')
  add('processWater',g?.addedWater??0,'water','supply')
  add('exports',y.electric.delivered,'grid','credit')
  add('useful',y.heat.delivered,'heat','credit')
  add('recyclate',m?.received??0,'recovered','credit')
  add('compostSold',m?.sold??0,'sold','credit')
  add('biogenic',b?b.biogenic*1000:0)
  add('dust',b?b.dust*1000:0)
  add('cod',y.water.codBypass)
  add('nitrogen',y.water.nh3nBypass)
  add('leakage',y.water.leakage)
  add('placed',y.placed)
  add('unresolved',y.allOpen)
  add('unusedPower',y.electric.unused)
  add('unusedHeat',y.heat.unused)
  return {year:y.year,flows}
})
process.stdout.write(JSON.stringify(results))
