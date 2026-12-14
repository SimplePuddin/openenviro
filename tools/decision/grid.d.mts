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
