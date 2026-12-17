/** Deterministic projections of the existing two-site grid. No changes to the solver. */
import {facilityFields, facilityNumbers, parseFacilityProfile} from '../../../apps/web/src/studioFacility.ts'
import {parseCanonicalEngineeringNumber as decimal} from '../../../packages/core/src/localizedNumber.ts'
import {assessGrid} from '../../decision/grid.mjs'

function requireValue(ok, message) {
  if (!ok) throw Error(message)
}

// A new profile starts empty. Revisions keep their provenance class, including examples.
export function facilityEdit(base, previous, request) {
  const {raw, source} = request
  requireValue(typeof source==='string' && source.trim() && source.length<=200 &&
    !/[\x00-\x1f\x7f]/.test(source), 'missing:source')
  requireValue(raw && typeof raw==='object' && !Array.isArray(raw) &&
    Object.keys(raw).length===facilityFields.length, 'fields')
  const canonical = {}
  for (const key of facilityFields) {
    const value=raw[key]
    requireValue(typeof value==='string' && value.trim(), 'missing:'+key)
    requireValue(value.length<=256, 'range:'+key)
    const text=value.trim().replace(',','.')
    const n=decimal(text)
    requireValue(Number.isFinite(n), 'number:'+key)
    const cap=key.endsWith('Capacity'), max=key.endsWith('Km') ? 100000 :
      ['years','discount','yield'].includes(key) ? 100 : 1e12
    requireValue(n>=0 && (n===0 ? !cap : n>=1e-12) && n<=max &&
      (key!=='years'||(Number.isSafeInteger(n)&&n>=1)), 'range:'+key)
    canonical[key]=text
  }
  const draft={kind:previous?.kind??'declared',source:source.trim(),raw:canonical}
  const parsed=parseFacilityProfile({schemaVersion:1,base,draft}).draft
  facilityNumbers(parsed)
  return parsed
}

function split(config,limits,direct) {
  const plan=assessGrid(config,limits,[direct,20-direct])
  const common={directLots:direct,sortLots:20-direct}
  if(typeof plan==='string')return {...common,status:plan}
  return {...common,status:'ok',direct:plan.sites.direct??0,sorting:plan.sites.sorting??0,
    landfill:plan.wetTDay.landfill,product:plan.wetTDay.product,
    capex:plan.capex,opex:plan.annualOpex,sales:plan.annualSales,cost:plan.npCost}
}

// Reapply one chosen split to each annual feed. This is a demand test, not a
// growth-adjusted cash flow or a new allocation in years that exceed a limit.
export function capacityStudy(grid, run, best) {
  const d=grid.assumptions,l=grid.limits
  const options=Array.from({length:21},(_,i)=>split(d,l,i))
  const feasible=options.filter(p=>p.status==='ok')
  requireValue(feasible.length===grid.feasible && !!feasible.length===!!best,'grid')
  const chosen=best?.lots[0][0]??null
  const years=[]
  if(best){
    requireValue(options[chosen].cost===best.npCost,'grid')
    const [directSite,sortSite]=d.options
    for(const year of run.annual){
      const load=year.dailyGenerated
      const lot=load/20
      const direct=chosen*lot, sorting=(20-chosen)*lot
      const product=sorting*sortSite.product
      const landfill=direct+sorting*(1-sortSite.product)
      const directMargin=directSite.capacity-direct
      const sortMargin=sortSite.capacity-sorting
      const exitMargin=d.landfillExitLimitTDay-landfill
      const limits=[]
      if(directMargin<0)limits.push('directCapacity')
      if(sortMargin<0)limits.push('sortCapacity')
      if(exitMargin<0)limits.push('landfill')
      const status=load===0?'empty':load>1e6||lot===0?'outside':limits.length?'over':'ok'
      years.push({year:year.year,load,direct,sorting,product,landfill,
        directMargin,sortMargin,exitMargin,status,limits})
    }
  }
  return {options,chosen,years,firstLimit:years.find(x=>x.status==='over')?.year??null}
}
