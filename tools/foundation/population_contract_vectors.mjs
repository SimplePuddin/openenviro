/** A single expected accept/reject table consumed by both source engines. */
import {projectPopulation} from '../../packages/core/src/population.ts'
export const populationCases=[
 ['growth',[2000,1000,2010,2000,2020],true],['constant',[2000,1000,2010,1000,2020],true],
 ['base-year',[2000,1000,2010,1200,2010],true],['decline-to-zero',[2010,600000,2020,500000,2070],true],
 ['fractional-output',[2000,1000,2003,1001,2004],true],['calendar-edge',[1,100,9998,100,9999],true],
 ['safe-integer-edge',[2000,Number.MAX_SAFE_INTEGER,2001,Number.MAX_SAFE_INTEGER,2002],true],
 ['fractional-history',[2000,1000.5,2010,1100,2030],false],['fractional-base',[2000,1000,2010,1100.5,2030],false],
 ['fractional-year',[2000.5,1000,2010,1100,2030],false],['zero-history',[2000,0,2010,1000,2020],false],
 ['negative-base',[2000,1000,2010,-100,2020],false],['bool-history',[2000,true,2010,1100,2030],false],
 ['string-history',[2000,'1000',2010,1100,2030],false],['null-base',[2000,1000,2010,null,2030],false],
 ['unsafe-history',[2000,Number.MAX_SAFE_INTEGER+1,2010,1100,2030],false],
 ['year-zero',[0,1000,2010,1100,2030],false],['year-too-large',[2000,1000,2010,1100,10000],false],
 ['unordered',[2010,1000,2010,1100,2030],false],['backwards',[2000,1000,2010,1100,2009],false],
 ['negative-arithmetic',[2010,600000,2020,500000,2071],false],['overflow',[1,1,2,10000,9999],false]
]
export function evaluatePopulationCases(){return populationCases.map(([name,input,expected])=>{try{return {name,input,expected,accepted:true,result:projectPopulation(...input)}}catch(e){if(!(e instanceof RangeError))throw e;return {name,input,expected,accepted:false}}})}
// This script is run as a subprocess; no network or file writes.
if(process.argv[1]&&new URL(import.meta.url).pathname.endsWith('/population_contract_vectors.mjs')&&process.argv[1].replaceAll('\\','/').endsWith('/population_contract_vectors.mjs'))console.log(JSON.stringify(evaluatePopulationCases()))
