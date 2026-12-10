// Exact optional synthetic inputs from thermal-reference-vectors.json.
import {THERMAL_ELEMENTS,GAS_SPECIES,type PyrolysisInput,type GasificationInput} from '../../../packages/core/src/thermalConversion.ts'
const source={kind:'SYNTHETIC' as const,citation:'Independent synthetic algebra example; not observed plant data'}
const elements=(v:readonly number[])=>Object.fromEntries(THERMAL_ELEMENTS.map((k,i)=>[k,v[i]??0])) as PyrolysisInput['feed']['dry']
const species=(v:readonly number[])=>Object.fromEntries(GAS_SPECIES.map((k,i)=>[k,v[i]??0])) as GasificationInput['products']['rawGas']['speciesKgPerKgWetFeed']
const product=(v:readonly number[],energy:number)=>({elementsKgPerKgWetFeed:elements(v),chemicalEnergyMjPerKgWetFeed:energy})
const feed=(mass:number,water:number,dry:readonly number[],lhv:number)=>({requestedWetKgPerDay:mass,moistureFraction:water,dry:elements(dry),dryLhvMjPerKg:lhv,source})
const operation=(capacity:number,hours:number,availability:number,heat:number)=>({capacityWetKgPerHour:capacity,scheduledHoursPerDay:hours,availabilityFraction:availability,deliveredHeatMjPerKgWetFeed:heat,auxElectricKwhPerKgWetFeed:0.1,source})
export const thermalExamples={
 pyrolysis:{feed:feed(1000,.2,[.5,.05,.35,.02,.01,.01,.06],18),operation:operation(50,10,.8,2),yieldSource:source,products:{char:product([.2,.008,.02,.006,.003,.001,.048],6),organicCondensate:product([.15,.02,.1,.002,.002,.002],5),noncondensableGas:product([.05,.012,.16,.008,.003,.005],2),aqueous:product([0,.022380106571936058,.17761989342806397],0)}} satisfies PyrolysisInput,
 gasification:{feed:feed(12.01,0,[1],30),operation:operation(1000,24,1,8),yieldSource:source,agent:{oxygenKgPerKgWetFeed:0,nitrogenKgPerKgWetFeed:0,steamKgPerKgWetFeed:1.500083263946711,source},products:{solidResidue:product([],0),tar:product([],0),aqueous:product([],0),rawGas:{speciesKgPerKgWetFeed:species([2.332223147377186,.1678601165695254]),chemicalEnergyMjPerKgWetFeed:35}}} satisfies GasificationInput,
}
