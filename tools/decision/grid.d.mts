import type {Run} from '../unified/engine.ts'

/** Projection available to the city's independent approval dialog. */
export declare function checkDesign(choice:unknown,run:Run):{
  sites:Record<string,number>
  capex:number
  annualOpex:number
  annualInventory:{tonneKm:number}
  npv:number
  annualKgCO2e:number
}

/** Cost-screening projection of the existing deterministic grid. */
export type GridPlan={lots:number[][];wetTDay:{input:number;product:number;other:number;landfill:number};capex:number;annualOpex:number;annualSales:number;npCost:number;annualInventory:{tonneKm:number}}
export type GridResult={schema:'oe-frontier/1';status:'FEASIBLE'|'INFEASIBLE';complete:boolean;enumerated:number;feasible:number;frontier:GridPlan[];caseSha256:string}
export declare function defaults():{productTarget:number;availableProduct:number;co2Limit:number|null;netMinimum:number|null;waterLimit:number|null;productPrice:number;exportPrice:number}
export declare function bindCity(input:unknown,summary:{dailyGenerated:number},days:number,digest:string):unknown
export declare function solveGrid(input:unknown,limits?:ReturnType<typeof defaults>):Promise<GridResult>
