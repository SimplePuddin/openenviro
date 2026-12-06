/** Presentation preference only. Never stores scenarios or engineering inputs. */
export const THEME_KEY = 'openenviro.design.theme.v1'
export const themes = ['dark', 'light', 'system'] as const
export type ThemePreference = typeof themes[number]
type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'setItem'>
export function resolveTheme(value: unknown): ThemePreference {
  return value === 'light' || value === 'system' ? value : 'dark'
}
export function readTheme(storage: Reader | null): ThemePreference {
  try { return resolveTheme(storage?.getItem(THEME_KEY)) } catch { return 'dark' }
}
export function saveTheme(storage: Writer | null, value: unknown): boolean {
  try { if (!storage) return false; storage.setItem(THEME_KEY, resolveTheme(value)); return true } catch { return false }
}
export const themeCopy = {
  en: { label: 'Appearance', dark: 'Dark', light: 'Light', system: 'System', unavailable: 'Appearance cannot be saved on this device.' },
  tr: { label: 'Görünüm', dark: 'Koyu', light: 'Açık', system: 'Sistem', unavailable: 'Görünüm tercihi bu cihazda kaydedilemiyor.' },
  de: { label: 'Darstellung', dark: 'Dunkel', light: 'Hell', system: 'System', unavailable: 'Die Darstellung kann auf diesem Gerät nicht gespeichert werden.' },
} as const
