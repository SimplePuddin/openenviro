/** UI decimal drafts only. Scientific models continue to receive finite numbers. */
const COMPLETE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/
const EDITING = /^[+-]?(?:(?:\d+(?:\.\d*)?|\.\d*)(?:[eE][+-]?\d*)?)?$/
const MAX_LENGTH = 256

type DecimalLanguage = 'en' | 'tr' | 'de'
function languageOf(language: unknown): DecimalLanguage {
  return language === 'tr' ? 'tr' : language === 'de' ? 'de' : 'en'
}

/** Only normalize one decimal comma in TR/DE. Never strip grouping separators. */
export function canonicalDecimalDraft(raw: string, language: unknown): string {
  if (raw.length > MAX_LENGTH || languageOf(language) === 'en' || raw.includes('.')) return raw
  if (!raw.includes(',')) return raw
  const canonical = raw.replace(',', '.')
  return EDITING.test(canonical.trim()) ? canonical : raw
}

/** Display a canonical decimal without rounding, grouping, or changing its magnitude. */
export function displayDecimalDraft(canonical: string, language: unknown): string {
  return languageOf(language) !== 'en' && canonical.length <= MAX_LENGTH && EDITING.test(canonical.trim())
    ? canonical.replace('.', ',') : canonical
}

/** An incomplete or malformed draft is invalid, not zero. No Number coercion of hex/binary. */
export function parseCanonicalEngineeringNumber(raw: string): number {
  if (raw.length > MAX_LENGTH) return NaN
  const text = raw.trim()
  if (!COMPLETE.test(text)) return NaN
  const value = Number(text)
  if (!Number.isFinite(value)) return NaN
  // Reject nonzero mantissas that underflow to zero instead of silently erasing them.
  if (value === 0 && /[1-9]/.test(text.split(/[eE]/)[0])) return NaN
  return value
}

export function decimalInputHint(language: unknown): string {
  switch (languageOf(language)) {
    case 'tr': return 'Binlik ayırıcı kullanmayın: 1234,5 veya 1234.5. Nokta ve virgül ondalık ayırıcıdır.'
    case 'de': return 'Keine Tausendertrennzeichen: 1234,5 oder 1234.5. Punkt und Komma sind Dezimalzeichen.'
    default: return 'Do not use thousands separators: enter 1234.5, not 1,234.5.'
  }
}
