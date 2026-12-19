import { splitLimits } from './splitContract'
import type { SplitSite } from './splitContract'

// Units are set by the local Studio contract. Money is real EUR of the first year.
export function limits(site: SplitSite) {
  const { capacity, reactor, cakeLimit, liquidLimit, conversion, capture, chp, water, aux } = splitLimits
  return {
    horizon: site.years.length, rate: 100, budget: 1e12, capital: 1e7, power: 100, stress: 100,
    fixed: 1e9, compostCost: 1e6, adCost: 1e6, disposal: 1e6, digestate: 1e6, sale: 1e6,
    capacity, reactor, cakeLimit, liquidLimit, sideLimit: 1e9, methaneCap: 1e12,
    conversion, capture, chp, water, aux,
  }
}
export type InvestmentField = keyof ReturnType<typeof limits>
export type InvestmentSettings = Record<InvestmentField, string>

export function example(site: SplitSite): InvestmentSettings {
  return {
    horizon: String(Math.min(10, site.years.length)), rate: '5', budget: '450000', capital: '250',
    fixed: '4000', compostCost: '24', adCost: '18', disposal: '22', digestate: '5', sale: '20',
    power: '0.22', stress: '80', methaneCap: '40000', sideLimit: '3', capacity: '15', reactor: '2000',
    cakeLimit: '2000', liquidLimit: '3000', conversion: '60', capture: '90', chp: '80', water: '0.1', aux: '25',
  }
}

export interface InvestmentYear {
  year: number; closing: number; remaining: number; designMargin: number; accepted: number; diverted: number; compost: number; volume: number
  common: number; emitted: number; netElectric: number; sold: number
  cake: number; liquid: number; side: number; flags: string[]
  costs: null | {
    fixed: number; processing: number; disposal: number; digestate: number
    sales: number; electric: number; stressElectric: number; base: number; stress: number
    factor: number; pvBase: number; pvStress: number
  }
}
export type Criterion = 'base' | 'stress' | 'regret'
export interface Plan extends Record<Criterion, number | null> {
  share: number; volume: number; capex: number; feasible: boolean
  violations: { code: string; year: number | null; excess: number | null }[]
  common: number; emitted: number; netElectric: number; sold: number; diverted: number
  years: InvestmentYear[]
}
export interface InvestmentReport {
  schema: 'oe-investment/1'
  id: string; revision: number; title: string; basis: string; recovery: string
  projectWritten: false; scenario: 'SYNTHETIC_SCREENING'
  settings: InvestmentSettings
  firstYear: number; lastYear: number; endYear: number; days: number
  assumptions: object; units: object; sources: object
  plans: Plan[]
  winners: Record<Criterion, number | null>
}
export type CalculateInvestment = (settings: InvestmentSettings) => Promise<InvestmentReport>

export function parseSetting(key: InvestmentField, raw: string, upper: number) {
  const value = raw.trim().replace(',', '.')
  if (key === 'horizon') return /^[1-9][0-9]*$/.test(value) && Number(value) <= upper ? value : null
  if (!/^(?:0|[1-9][0-9]{0,12})(?:[.][0-9]{1,6})?$/.test(value)) return null
  // Check the fraction separately at large upper bounds where doubles lose decimal places.
  const [whole, fraction = '0'] = value.split('.')
  return Number(whole) > upper || (Number(whole) === upper && Number(fraction) > 0) ? null : value
}

export async function loadSettings(file: File, site: SplitSite): Promise<InvestmentSettings> {
  if (!file.size || file.size > 4 * 1024 * 1024) throw Error('record')
  const record = JSON.parse(await file.text())
  const bounds = limits(site)
  const fields = Object.keys(bounds) as InvestmentField[]
  if (record?.schema !== 'oe-investment/1' || !record.settings || typeof record.settings !== 'object' ||
      Object.keys(record.settings).length !== fields.length) throw Error('record')
  if (record.basis !== site.basis) throw Error('basis')
  for (const field of fields) {
    const value = record.settings[field]
    if (typeof value !== 'string' || value.length > 32 || parseSetting(field, value, bounds[field]) !== value)
      throw Error('record')
  }
  // Ignore all imported rankings, monetary results, project identifiers and annual flows.
  return record.settings
}
