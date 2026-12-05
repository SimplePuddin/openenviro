/** M15.01: deterministic translations, with no browser, storage or calculation side effects. */
import { EN_MESSAGES, TR_MESSAGES, DE_MESSAGES, type MessageCatalog, type MessageKey } from './i18nMessages.ts';
export type { MessageKey } from './i18nMessages.ts';

export const SUPPORTED_LANGUAGES = Object.freeze(['en', 'tr', 'de'] as const);
export type Language = typeof SUPPORTED_LANGUAGES[number];
export const DEFAULT_LANGUAGE: Language = 'en';
export type MessageParameters = Readonly<Record<string, string | number>>;
export type Translator = (key: MessageKey, parameters?: MessageParameters) => string;

export const LANGUAGE_METADATA = Object.freeze({
  en: Object.freeze({ locale: 'en-US', nativeName: 'English', direction: 'ltr' }),
  tr: Object.freeze({ locale: 'tr-TR', nativeName: 'Türkçe', direction: 'ltr' }),
  de: Object.freeze({ locale: 'de-DE', nativeName: 'Deutsch', direction: 'ltr' }),
} as const satisfies Record<Language, { locale: string; nativeName: string; direction: 'ltr' | 'rtl' }>);

const CATALOGS: Readonly<Record<Language, MessageCatalog>> = Object.freeze({ en: EN_MESSAGES, tr: TR_MESSAGES, de: DE_MESSAGES });
export const MESSAGE_KEYS: readonly MessageKey[] = Object.freeze(Object.keys(EN_MESSAGES) as MessageKey[]);
const own = (obj: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(obj, key);

/** Accept canonical language tags, including regions. Unsupported or malformed input falls back to English. */
export function resolveLanguage(value: unknown): Language {
  if (typeof value !== 'string' || value.trim() === '') return DEFAULT_LANGUAGE;
  try {
    const canonical = Intl.getCanonicalLocales(value.trim())[0];
    const primary = canonical?.split('-')[0];
    return primary === 'tr' || primary === 'en' || primary === 'de' ? primary : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function getLanguageMetadata(value: unknown) {
  return LANGUAGE_METADATA[resolveLanguage(value)];
}

/** Named placeholders are inserted exactly once, as text. Do not render results as raw HTML. */
export function translate(language: unknown, key: MessageKey, parameters: MessageParameters = {}): string {
  if (!own(EN_MESSAGES, key)) throw new RangeError(`Unknown translation key: ${String(key)}`);
  if (parameters === null || typeof parameters !== 'object' || Array.isArray(parameters)) {
    throw new TypeError('Translation parameters must be an object.');
  }
  const template = CATALOGS[resolveLanguage(language)][key];
  const names = new Set(Array.from(template.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g), match => match[1]));
  for (const name of names) {
    if (!own(parameters, name)) throw new RangeError(`Missing translation parameter: ${name}`);
    const value = parameters[name];
    if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new TypeError(`Invalid translation parameter: ${name}`);
    }
  }
  for (const name of Object.keys(parameters)) {
    if (!names.has(name)) throw new RangeError(`Unexpected translation parameter: ${name}`);
  }
  return template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (_match, name: string) => String(parameters[name]));
}

/** A translator is scoped to one resolved language; switching languages creates a new translator. */
export function createTranslator(language: unknown): Translator {
  const resolved = resolveLanguage(language);
  return (key, parameters) => translate(resolved, key, parameters);
}
