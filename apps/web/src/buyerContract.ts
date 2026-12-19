/** Annual values from the same Studio revision. Yearly masses in wet tonnes, space in m³, charges in EUR. */
export interface ImpactCase {
  feed:number; screen:number; product:number; opening:number; available:number; sold:number; closing:number;
  overflow:number; returned:number; open:number; common:number; unresolved:number; margin:number;
  occupied:number; remaining:number; designMargin:number; uncertain:boolean; status:string; sale:string; flags:string[];
  revenue:number; waterCost:number; haul:number; disposal:number; total:number|null; net:number|null
}
export interface ImpactYear {
  year:number; generated:number; sorted:number; before:ImpactCase; after:ImpactCase;
  change:number|null; lostRevenue:number; extraHaul:number; extraDisposal:number;
}
export interface Impact {
  schema:'buyer-impact/1'; model:'compost-receiver-v1'; id:string; title:string; revision:number;
  referenceRevision:number; priceYear:number; designYear:number; gate:string; receiver:string;
  buyer:string; storage:number; capacity:number; price:number; synthetic:boolean;
  hasBuyer:boolean; undo:boolean; redo:boolean; recovery:string; ticket?:string; years:ImpactYear[]
}
