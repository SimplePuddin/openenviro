/** Fixed, versioned transcription of two rounded official statistical indicators.
 * No raw tonnage, observed landfill destination or site design is inferred.
 * Data: Defra/WasteDataFlow, OGL v3.0; code: repository MIT licence.
 */
import {calculateLandfillCapacitySchedule} from './landfillCapacity.ts'
import {LANDFILL_ENGINE_FINGERPRINT} from './landfillEngineIdentity.ts'

export const MUNICIPAL_SOURCE = Object.freeze({
  id:'gb-milton-keynes-household-2024-25-defra-table6-v1',
  authority:'Milton Keynes Council',country:'England, United Kingdom',
  periodStart:'2024-04-01',periodEnd:'2025-03-31',published:'2026-03-31',
  publisher:'Department for Environment, Food & Rural Affairs (Defra)',
  dataset:'WasteDataFlow; Local authority collected waste management annual results 2024/25',
  locator:'Table 6, South East, Milton Keynes Council',
  url:'https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results/local-authority-collected-waste-management-annual-results-202425',
  licence:'Open Government Licence v3.0',
  licenceUrl:'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
  attribution:'Contains public sector information from Defra (WasteDataFlow), licensed under the Open Government Licence v3.0.',
  scope:'England household waste (ex-NI 192), not all local authority collected waste or the narrower waste from households measure.',
  resolutionPercentagePoints:0.1,
  recyclingPercent:63.2,organicShareOfRecyclingPercent:51.6,
  annualTotalTonnes:null,landfillTonnes:null,
  rawWorkbookVerified:false,
})
export const MUNICIPAL_LIMITS = Object.freeze([
  'Reported percentages are rounded to one decimal place. Derived masses are illustrative, not observed tonnages.',
  'Organic recycling includes organic treatment pathways; it is not an incoming compost feed or finished compost yield.',
  'Not recycled is not synonymous with landfill; it can include incineration and other treatment.',
  'The annual mass, landfill share, density, cover and reserve in a scenario are user assumptions, not observations about Milton Keynes.',
  'No actual site geometry, available capacity, gas, emissions, costs, permits or external scientific validation are provided.',
  'Source is a fixed transcription of Table 6; the underlying ODS row has not been independently inspected.'
])
export type MunicipalAssumptions={totalTonnes:number;landfillShareOfNotRecycled:number;density:number;cover:number;reserve:number}
const keys=['totalTonnes','landfillShareOfNotRecycled','density','cover','reserve'] as const
export function municipalMass(totalTonnes:number){
  if(typeof totalTonnes!=='number'||!Number.isFinite(totalTonnes)||totalTonnes<0||totalTonnes>1e9)throw new RangeError('Mass must be 0 to 1e9 metric tonnes')
  const recycled=totalTonnes*(MUNICIPAL_SOURCE.recyclingPercent/100)
  const organic=recycled*(MUNICIPAL_SOURCE.organicShareOfRecyclingPercent/100)
  const nonOrganic=recycled-organic
  const notRecycled=totalTonnes-recycled
  if(totalTonnes>0&&(organic===0||nonOrganic===0||notRecycled===0))throw new RangeError('Mass below numerical resolution')
  return {totalTonnes,recycled,organic,nonOrganic,notRecycled,observedLandfillTonnes:null}
}
export function municipalScenario(input:MunicipalAssumptions){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)||typeof input[k]!=='number'||!Number.isFinite(input[k])))throw new TypeError('Complete numeric assumptions required')
  const {totalTonnes,landfillShareOfNotRecycled,density,cover,reserve}=input
  if(landfillShareOfNotRecycled<0||landfillShareOfNotRecycled>1||density<.1||density>3||cover<0||cover>1||reserve<0||reserve>1)throw new RangeError('Scenario assumptions outside screening bounds')
  const mass=municipalMass(totalTonnes),landfill=mass.notRecycled*landfillShareOfNotRecycled
  if(mass.notRecycled>0&&landfillShareOfNotRecycled>0&&landfill===0)throw new RangeError('Landfill mass below numerical resolution')
  const airspace=calculateLandfillCapacitySchedule([{year:2025,annualLandfill:landfill,compactedDensity:density,coverFractionOfWasteVolume:cover}],{reserveFraction:reserve})
  return {kind:'HYPOTHETICAL_NOT_MEASURED' as const,assumptions:{totalTonnes,landfillShareOfNotRecycled,density,cover,reserve},mass,landfill,otherNotRecycled:mass.notRecycled-landfill,occupiedVolume:airspace.occupiedVolume,targetAirspace:airspace.targetAirspace,capacityAdequate:airspace.capacityAdequate,yearLabel:'FY ending 2025; one hypothetical reporting-period mass, not a calendar projection'}
}
export function municipalRecord(input:MunicipalAssumptions|null=null){
  return {kind:'openenviro-municipal-reference',schemaVersion:1,source:MUNICIPAL_SOURCE,normalizedBasis:'100 metric tonnes (not observed annual mass)',normalized:municipalMass(100),scenario:input===null?null:municipalScenario(input),engineFingerprint:LANDFILL_ENGINE_FINGERPRINT,limits:MUNICIPAL_LIMITS}
}
