/** Presentation-only formatting and language persistence. No engineering state. */
import { resolveLanguage, getLanguageMetadata, type Language } from './i18n.ts';
import { EN_MESSAGES, TR_MESSAGES, DE_MESSAGES, type MessageKey } from './i18nMessages.ts';
import { DISPLAY_LABELS } from './presentationLabels.ts';

export const LANGUAGE_PREFERENCE_KEY = 'openenviro.presentation.language.v1';
export type LanguageStorage = Pick<StorageLike, 'getItem' | 'setItem'>;
interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; }
export function readLanguagePreference(storage: LanguageStorage | null): Language {
  try { return resolveLanguage(storage?.getItem(LANGUAGE_PREFERENCE_KEY)); }
  catch { return 'en'; }
}
export function saveLanguagePreference(storage: LanguageStorage | null, value: unknown): boolean {
  try { if (!storage) return false; storage.setItem(LANGUAGE_PREFERENCE_KEY, resolveLanguage(value)); return true; }
  catch { return false; }
}
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const foundation = new Map<string, MessageKey>();
for (const key of Object.keys(EN_MESSAGES) as MessageKey[]) {
  if (!EN_MESSAGES[key].includes('{')) foundation.set(EN_MESSAGES[key], key);
}
/** Exact match only. Call exclusively for authored UI copy, never for user labels or IDs. */
export function displayText(language: unknown, text: string): string {
  const lang = resolveLanguage(language);
  if (lang === 'en') return text;
  const key = text.trim();
  const central = foundation.get(key);
  const translated = own(DISPLAY_LABELS, key) ? DISPLAY_LABELS[key][lang === 'tr' ? 0 : 1]
    : central ? (lang === 'tr' ? TR_MESSAGES : DE_MESSAGES)[central] : undefined;
  if (translated === undefined) return text;
  return text.replace(key, () => translated);
}
export function formatDisplayNumber(language: unknown, value: number | null, options: Intl.NumberFormatOptions = {}): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(getLanguageMetadata(language).locale, options).format(value);
}
export function formatDisplayDate(language: unknown, value: Date | string | number, options: Intl.DateTimeFormatOptions = {}): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat(getLanguageMetadata(language).locale, options).format(date);
}
