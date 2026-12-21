import { parseSetting } from './investmentContract'

export type Freight = { gate: string; km: string; rate: string; source: string }
export const quoteKeys = ['gate', 'km', 'rate', 'source'] as const
export const emptyQuote: Freight = { gate: '', km: '', rate: '', source: '' }

// Compare against the delivered-rate ceiling before submission, including the
// final decimal place of the product. Only the Studio solver issues prices.
function micro(value: string) {
  const [whole, part = ''] = value.split('.')
  return BigInt(whole + part.padEnd(6, '0'))
}
export function invalidQuote(raw: Freight): keyof Freight | undefined {
  for (const key of quoteKeys) {
    const s = raw[key]
    if (typeof s !== 'string' || s !== s.trim()) return key
    if (key === 'source') {
      if (!s || s.length > 100 || /[\p{C}\p{Zl}\p{Zp}]|[^\S ]/u.test(s)) return key
    } else if (parseSetting('digestate', s, key === 'km' ? 100000 : 1000000) !== s) return key
  }
  if (micro(raw.gate) * 1000000n + micro(raw.km) * micro(raw.rate) > 1000000000000000000n) return 'rate'
}

export const rangeKeys = ['priceMin', 'priceMax', 'kmMin', 'kmMax', 'source'] as const
export type Ranges = Record<typeof rangeKeys[number], string>

// Accept a point interval as a deliberate choice. A missing endpoint has no default.
// The upper haul must obey the same exact combined-rate check as the point quote.
export function invalidRanges(raw: Ranges, freight: Freight): keyof Ranges | undefined {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).length !== rangeKeys.length) return 'source'
  for (const k of rangeKeys) {
    const v = raw[k]
    if (typeof v !== 'string' || v !== v.trim()) return k
    if (k === 'source') {
      if (invalidQuote({ ...freight, source: v })) return k
    } else if (parseSetting('digestate', v, k.startsWith('km') ? 1e5 : 1e6) !== v) return k
  }
  if (micro(raw.priceMin) > micro(raw.priceMax)) return 'priceMax'
  if (micro(raw.kmMin) > micro(raw.kmMax) || invalidQuote({ ...freight, km: raw.kmMax })) return 'kmMax'
}
