/** Receiver inventory in wet tonnes, shared disposal in m³ and incremental
 * charges in the routing price year. No credit for unsold inventory. */
import {number,ratio} from './routing.mjs'

const check=(ok,code='componentBalance')=>{if(!ok)throw Error(code)}
const abs=n=>n<0n?-n:n
const zero=[0n,1n]

// A long series can have different denominators every year. Cancel the
// shared factors before arithmetic so a running sum never has to repeat
// Euclid's algorithm on two independent, multi-thousand-digit integers.
function gcd(a,b){
  let x=abs(a),y=abs(b)
  while(y)[x,y]=[y,x%y]
  return x
}
export function reduce([n,d]){
  check(d>0n)
  const g=gcd(n,d)
  return [n/g,d/g]
}
function sum([a,b],[c,d]){
  const g=gcd(b,d)
  const n=a*(d/g)+c*(b/g)
  if(!n)return zero
  const k=gcd(n,g)
  return [n/k,(b/g)*(d/k)]
}
function product([a,b],[c,d]){
  if(!a||!c)return zero
  const g=gcd(a,d),h=gcd(c,b)
  return [(a/g)*(c/h),(b/h)*(d/g)]
}
export const fraction=x=>reduce(ratio(String(x).replace(',','.')))
export const add=(...items)=>items.reduce(sum)
export const sub=(x,[c,d])=>sum(x,[-c,d])
export const mul=(...items)=>items.reduce(product)
export function div(x,[c,d]){
  check(c!==0n)
  return product(x,c>0n?[d,c]:[-d,-c])
}

// The routing ledger's relative eight-epsilon rule applies at a constraint.
// No absolute cutoff: even a trace amount exceeds a zero capacity.
export function margin([a,b],[c,d]){
  const x=a*d,y=c*b
  return (abs(x-y)<<49n)<=(x>y?x:y)?zero:sub([a,b],[c,d])
}

export function value([n,d]){
  if(!n)return 0
  if(abs(n)<2n**53n&&d<2n**53n)return Number(n)/Number(d)
  // The running denominator can exceed the binary64 range. Divide first,
  // retaining at least 64 significant bits even for very small quantities.
  const shift=68+4*(d.toString(16).length-abs(n).toString(16).length)
  const scaled=shift>=0?(n<<BigInt(shift))/d:n/(d<<BigInt(-shift))
  const x=Number(scaled)*2**(-shift)
  check(Number.isFinite(x)&&x!==0)
  return x
}

export function validateOutlet(plant){
  const {buyer,outlet}=plant
  check(outlet==='common'||outlet==='unresolved','missing:outlet')
  const config={outlet,storage:number(plant.storage,'storage',1e9),
    distance:number(plant.distance,'distance',100000),waterRate:number(plant.waterRate,'waterRate'),buyer:null}
  if(buyer===null)return config
  const keys='name source start end capacity price quality'.split(' ')
  check(buyer&&typeof buyer==='object'&&!Array.isArray(buyer)&&
    Object.keys(buyer).length===keys.length&&keys.every(k=>Object.hasOwn(buyer,k)),'fields')
  for(const [k,max] of [['name',60],['source',160]]){
    const s=buyer[k]
    check(typeof s==='string'&&s&&s.trim()===s&&s.length<=max&&
      !/[\x00-\x1f\x7f-\x9f\ud800-\udfff\u2028-\u202e\u2066-\u2069]/u.test(s),'missing:buyer-'+k)
  }
  check(typeof buyer.quality==='boolean','missing:buyer-quality')
  const start=number(buyer.start,'buyer-start',9999,1),end=number(buyer.end,'buyer-end',9999,1)
  check(start<=end,'plantWindow:buyer-end')
  config.buyer={quality:buyer.quality,start,end,
    capacity:number(buyer.capacity,'buyer-capacity',1e9),price:number(buyer.price,'buyer-price')}
  return config
}

function inventory(year,opening,product,buyer,storage){
  const available=add(opening,product)
  const capacity=buyer?fraction(buyer.capacity):zero
  const sale=!buyer?'none':!buyer.quality?'quality':year<buyer.start||year>buyer.end?'closed':
    !available[0]?'empty':margin(capacity,available)[0]<0n?'limit':'within'
  const sold=sale==='within'?available:sale==='limit'?capacity:zero
  const unsold=sub(available,sold)
  const closing=margin(storage,unsold)[0]<0n?storage:unsold
  const overflow=sub(unsold,closing)
  check(overflow[0]>=0n&&sub(available,add(sold,closing,overflow))[0]===0n)
  return {sale,sold,available,closing,overflow}
}

function limits(q,row,spare){
  const flags=q.flags.filter(id=>id!=='common')
  if(spare<0)flags.push('common')
  if(row.landMargin<0)flags.push('area')
  if(row.fanMargin<0)flags.push('fan')
  if(row.powerMargin<0)flags.push('energy')
  return flags
}

function pricing(q,status,config,freight,rate,sold,returned,exact){
  const revenue=mul(sold,fraction(config.buyer?.price??0))
  const waterCost=mul(exact.addition,fraction(config.waterRate))
  const haul=mul(returned,fraction(config.distance),freight)
  const disposal=mul(returned,rate)
  const extra=add(waterCost,haul,disposal)
  const baseline=q.total
  const costs={baseline,revenue:value(revenue),waterCost:value(waterCost),haul:value(haul),disposal:value(disposal)}
  if(status!=='ok'||baseline===null)return {...costs,total:null,net:null,delta:null}
  // Compute the change from the changed legs only. Subtracting two rounded
  // city totals would erase small conditioning charges or sale credits.
  const total=add(exact.baseline,extra)
  return {...costs,total:value(total),net:value(margin(total,revenue)),delta:value(margin(extra,revenue))}
}

function balance(a,b){
  check(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=64*Number.EPSILON*Math.max(a,b))
}

export function settle(routing,tail,baseline,rows,config,basis){
  check(rows.length>0&&rows.length===baseline.length&&rows.length===basis.length,'fields')
  const storage=fraction(config.storage),space=fraction(tail.space)
  const percent=fraction(100)
  const factor=k=>div(add(percent,fraction(tail[k])),percent)
  const volume=div(factor('cover'),fraction(tail.density)),reserve=factor('reserve')
  const rated=mul(fraction(routing.days),fraction(routing.capacity))
  const freight=fraction(routing.freight),rate=fraction(routing.rate)
  let carry=zero,known=zero,pending=zero
  return rows.map((row,i)=>{
    const q=baseline[i],exact=basis[i]
    check(q.year===row.year&&(!i||row.year===rows[i-1].year+1),'plantLink:receiver')
    const opening=carry
    const {sale,available,sold,closing,overflow}=inventory(row.year,opening,reduce(exact.product),config.buyer,storage)
    carry=closing
    const rejects=add(reduce(exact.screen),overflow)
    const returned=config.outlet==='common'?rejects:zero
    const open=config.outlet==='unresolved'?rejects:zero
    const common=add(reduce(exact.common),returned),unresolved=add(reduce(exact.unresolved),open)
    const spare=value(margin(margin(rated,exact.common),returned))
    known=add(known,common)
    pending=add(pending,unresolved)
    const cumulative=mul(known,volume)
    const remaining=value(margin(space,cumulative))
    const designMargin=value(margin(space,mul(cumulative,reserve)))
    const stressMargin=value(margin(space,mul(add(known,pending),volume,reserve)))
    const uncertain=pending[0]>0n
    const flags=limits(q,row,spare)
    const status=flags.length?'over':remaining<0?'full':uncertain?'unresolved':
      !q.generated&&!opening[0]?'empty':'ok'
    const stock={opening:value(opening),available:value(available),sold:value(sold),closing:value(closing),
      overflow:value(overflow),returned:value(returned),open:value(open),common:value(common),
      unresolved:value(unresolved),margin:spare,occupied:value(mul(common,volume)),cumulative:value(cumulative),
      remaining,designMargin,stressMargin,uncertain,status,sale,flags}
    balance(row.feed,q.accepted)
    balance(stock.available,stock.opening+row.product)
    balance(stock.available,stock.sold+stock.closing+stock.overflow)
    balance(row.screen+stock.overflow,stock.returned+stock.open)
    balance(q.generated+stock.opening+row.addition,q.received+q.otherProducts+stock.common+
      stock.unresolved+row.loss+row.removed+stock.sold+stock.closing)
    return {...row,...stock,...pricing(q,status,config,freight,rate,sold,returned,exact)}
  })
}
