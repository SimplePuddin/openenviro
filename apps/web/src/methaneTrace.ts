import type {projectLandfillGas} from '../../../packages/core/src/landfillGas.ts'
import {ENGINEERING_MODEL_ID, ENGINEERING_MODEL_FINGERPRINT} from '../../../packages/core/src/engineeringIdentity.ts'

/** Read only the evaluated production series. No alternative time grid or new solver.
 * Apply the existing decay factor once per elapsed year to avoid underflow of
 * an isolated power before multiplying by the initial contribution. */
export function methaneTrace(gas:ReturnType<typeof projectLandfillGas>,year:number) {
  const row=gas.rows[year-gas.startYear]
  if(!row || row.year!==year) throw new RangeError('Invalid inspection year')
  const intake=gas.rows.slice(0,gas.closureYear-gas.startYear+1).map(r=>[r.year,r.acceptedMass])
  let sum=0
  const cohorts=intake.slice(0,year-gas.startYear).map(([a,mass])=>{
    let methane=mass*gas.methanePotential*gas.firstYearFactor
    for(let y=a+1;y<year;y++) methane*=gas.annualDecayFactor
    sum+=methane
    return {year:a,mass,methane}
  })
  const gap=Math.expm1(gas.decayRate/10)
  return {
    schema:'oe-methane/1',model:ENGINEERING_MODEL_ID,fingerprint:ENGINEERING_MODEL_FINGERPRINT,
    method:'FOD-R10/1',guide:'EPA-600/R-05/047 §1.2 (2005-05)',
    equation:'a<y: M[a]*L0*k/10 * sum(exp(-k*(y-a-1+j/10)), j=1..10)',
    reference:'OPEN_REFERENCE_DISCREPANCY',scope:'Generated CH4 only',
    units:{mass:'Mg wet',k:'1/a',l0:'m³ CH4/Mg wet',fraction:'v/v',annual:'m³ CH4/a',cumulative:'m³ CH4'},
    // Ratio of the two quadrature sums only when methane generation is nonzero.
    leftGridRelativeGap:row.methaneVolume>0&&Number.isFinite(gap)?gap:null,
    year,k:gas.decayRate,l0:gas.methanePotential,intake,cohorts,sum,
    annual:row.methaneVolume,cumulative:row.cumulativeMethaneVolume,residual:row.methaneVolume-sum
  }
}
