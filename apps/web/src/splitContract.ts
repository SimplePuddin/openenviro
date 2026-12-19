/** The desk keeps the approved city. This module sends only proposed settings.
 * All mass flows are annual tonnes. Energy in kWh, dry gas in Nm³, volume in m³.
 */
export interface SplitSite {
  id: string
  revision: number
  basis: string
  title: string
  receiver: string
  source: string
  kind: string
  gate: string
  days: number
  designYear: number
  firstYear: number
  lastYear: number
  years: number[]
}

export const splitLimits = {
  share: 100, capacity: 1e6, reactor: 1e9, cakeLimit: 1e9, liquidLimit: 1e9,
  conversion: 100, capture: 100, chp: 100, water: 10, aux: 1e4,
}
export type Setting = keyof typeof splitLimits
export type SplitSettings = Record<Setting, string>
export const settingKeys = Object.keys(splitLimits) as Setting[]

export const teachingCase: SplitSettings = {
  share: '50', capacity: '10', conversion: '60', capture: '90', chp: '80',
  water: '0.1', aux: '25', cakeLimit: '2000', liquidLimit: '3000', reactor: '500',
}

interface Digestion {
  wet: number; waterIn: number; dry: number; bio: number; eligible: number
  addedWater: number; reactionWater: number; freeWater: number; converted: number
  digestate: number; cake: number; liquid: number; gasMass: number; sideMass: number
  methane: number; co2: number; captured: number; fugitive: number; chp: number
  flare: number; slip: number; emitted: number; grossElectric: number; auxElectric: number
  netElectric: number; grossHeat: number; heatDemand: number; netHeat: number
  volume: number; massError: number; waterError: number; methaneError: number
}
interface Common {
  product: number; sold: number; common: number; remaining: number
  blower: number; unresolved: number
}
export interface SplitYear extends Common {
  year: number; generated: number; sorted: number; received: number; otherProducts: number
  accepted: number; requested: number; diverted: number; spill: number; compost: number
  opening: number; closing: number; returned: number; overflow: number; flags: string[]
  cakeSent: number; liquidSent: number; cakeOpen: number; liquidOpen: number
  addition: number; screen: number; loss: number; removed: number; open: number
  reactorMargin: number; netElectric: number; cityError: number; baseline: Common; ad: Digestion
}
export interface SplitReport {
  schema: 'oe-feed-split/1'
  id: string
  revision: number
  basis: string
  settings: SplitSettings
  years: SplitYear[]
  baselineFirstFull: number | null
  firstFull: number | null
  firstLimit: number | null
  firstShortfall: number | null
  assumptions: object
}
export type CalculateSplit = (settings: SplitSettings) => Promise<SplitReport>
export type SplitLanguage = 'tr' | 'en' | 'de'

export function readNumber(key: Setting, text: string) {
  const normalized = text.trim().replace(',', '.')
  return /^(?:0|[1-9][0-9]{0,9})(?:[.][0-9]{1,6})?$/.test(normalized) &&
    Number(normalized) <= splitLimits[key] ? normalized : null
}

/** Only the bounded, matching input subset can enter the draft. No imported result is displayed. */
export async function readDraft(file: File, basis: string): Promise<SplitSettings> {
  if (!file.size || file.size > 4 * 1024 * 1024) throw Error('record')
  const record = JSON.parse(await file.text())
  if (record?.schema !== 'oe-feed-split/1' || !record.settings || typeof record.settings !== 'object' ||
    Object.keys(record.settings).length !== settingKeys.length || !settingKeys.every(key => {
      const raw = record.settings[key]
      return typeof raw === 'string' && readNumber(key, raw) === raw
    })) throw Error('record')
  if (record.basis !== basis) throw Error('basis')
  return record.settings
}
