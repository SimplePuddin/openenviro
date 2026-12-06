import { useSyncExternalStore } from 'react'
import { localizeEngineeringMessage } from '../../../../packages/core/src/engineeringLocalization'
import { getLanguageMetadata, resolveLanguage, type Language } from '../../../../packages/core/src/i18n'
import { LANGUAGE_PREFERENCE_KEY, readLanguagePreference, saveLanguagePreference, displayText } from '../../../../packages/core/src/presentation'

function storage() { try { return window.localStorage } catch { return null } }
let current: Language = readLanguagePreference(storage())
const subscribers = new Set<() => void>()
function update(next: Language) {
  if (current === next) return
  current = next
  for (const listener of subscribers) listener()
}
function subscribe(listener: () => void) {
  subscribers.add(listener)
  return () => { subscribers.delete(listener) }
}
function snapshot() { return current }
if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  if (event.key === LANGUAGE_PREFERENCE_KEY || event.key === null) update(readLanguagePreference(storage()))
})
export function useOpenEnviroLanguage() { return useSyncExternalStore(subscribe, snapshot, () => 'en' as Language) }
export function setOpenEnviroLanguage(value: unknown) {
  const next = resolveLanguage(value)
  const saved = saveLanguagePreference(storage(), next)
  update(next)
  return saved
}
export function oeLocale() { return getLanguageMetadata(current).locale }
export function oeText(value: string): string
export function oeText(value: string | null | undefined): string | null | undefined
export function oeText(value: string | null | undefined) { return typeof value === "string" ? displayText(current, value) : value }

/* OE_ENGINEERING_LOCALIZATION_M1902 */
export function oeEngineeringMessage(value: string): string {
  return localizeEngineeringMessage(current, value)
}
