import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, LANGUAGE_METADATA, MESSAGE_KEYS, resolveLanguage, getLanguageMetadata, translate, createTranslator, type MessageKey } from '../src/i18n.ts';
import { EN_MESSAGES, TR_MESSAGES, DE_MESSAGES } from '../src/i18nMessages.ts';

test('English remains the default', () => assert.equal(DEFAULT_LANGUAGE, 'en'));
test('Only implemented languages are advertised', () => assert.deepEqual(SUPPORTED_LANGUAGES, ['en', 'tr', 'de']));
for (const [value, expected] of [['en', 'en'], ['tr', 'tr'], ['TR-tr', 'tr'], ['tr-CY', 'tr'], ['en-GB', 'en'], ['  tr  ', 'tr'], ['de-DE', 'de'], ['tr_TR', 'en'], ['tr-invalid!', 'en'], ['', 'en'], [null, 'en'], [undefined, 'en'], [123, 'en'], [Object.create(null), 'en']] as const) {
  test(`Language resolution: ${typeof value === 'object' && value !== null ? 'object' : String(value)}`, () => assert.equal(resolveLanguage(value), expected));
}
test('Metadata exposes native names and BCP 47 locales', () => {
  assert.deepEqual(getLanguageMetadata('tr-TR'), {locale: 'tr-TR', nativeName: 'Türkçe', direction: 'ltr'});
  assert.deepEqual(getLanguageMetadata('fr'), LANGUAGE_METADATA.en);
});
test('Every English key has a Turkish counterpart and no extra keys', () => assert.deepEqual(Object.keys(TR_MESSAGES).sort(), [...MESSAGE_KEYS].sort()));
test('Every catalog message is non-empty and has balanced placeholders', () => {
  for (const catalog of [EN_MESSAGES, TR_MESSAGES, DE_MESSAGES]) for (const key of MESSAGE_KEYS) {
    assert.ok(catalog[key].trim(), key);
    assert.doesNotMatch(catalog[key].replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g, ''), /[{}]/, key);
  }
});
test('Named placeholder sets match across catalogs', () => {
  const placeholders = (s: string) => [...new Set(s.match(/\{[A-Za-z][A-Za-z0-9_]*\}/g) ?? [])].sort();
  for (const key of MESSAGE_KEYS) for (const catalog of [TR_MESSAGES, DE_MESSAGES]) assert.deepEqual(placeholders(catalog[key]), placeholders(EN_MESSAGES[key]), key);
});
test('All catalog messages can be rendered in both languages', () => {
  for (const key of MESSAGE_KEYS) {
    const args = Object.fromEntries(Array.from(EN_MESSAGES[key].matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g), m => [m[1], 42]));
    for (const lang of SUPPORTED_LANGUAGES) assert.doesNotMatch(translate(lang, key, args), /[{}]/, key);
  }
});
test('English and Turkish navigation labels use the requested catalog', () => {
  assert.equal(translate('en', 'nav.waste.name'), 'Waste Lab');
  assert.equal(translate('tr', 'nav.waste.name'), 'Atık Laboratuvarı');
});
test('Turkish characters remain intact', () => assert.equal(translate('tr', 'app.hero.build'), 'Sürdürülebilir tasarla.'));
test('Unknown languages use the English catalog', () => assert.equal(translate('fr', 'language.label'), 'Language'));
test('Placeholders accept finite numbers and strings', () => assert.equal(translate('tr', 'common.loadSakarya', {year: 2060}), 'Sakarya 2060 senaryosunu yükle'));
test('Translation allows a different placeholder order', () => assert.equal(translate('tr', 'common.objectives', {completed: 2, total: 3}), '3 hedeften 2 tanesi karşılandı'));
test('Inserted text is literal and never recursively expanded', () => assert.equal(translate('en', 'common.comparison', {first: '{second} $&', second: 'B'}), 'Compare {second} $& with B'));
test('User text is returned as text without altering it', () => assert.equal(translate('en', 'common.error', {message: '<b>example</b>'}), 'An error occurred: <b>example</b>'));
test('Missing parameters are rejected', () => assert.throws(() => translate('en', 'common.objectives', {completed: 1}), /Missing translation parameter: total/));
test('Unexpected parameters are rejected', () => assert.throws(() => translate('en', 'common.save', {other: 1}), /Unexpected translation parameter/));
test('Inherited parameters are not accepted', () => assert.throws(() => translate('en', 'common.loadSakarya', Object.create({year: 2060})), /Missing translation parameter/));
test('Non-finite or non-scalar parameters are rejected', () => {
  for (const year of [NaN, Infinity, -Infinity, null, true, {}]) assert.throws(() => translate('en', 'common.loadSakarya', {year} as never), /Invalid translation parameter/);
});
test('Invalid parameter containers are rejected', () => {
  for (const args of [null, 5, []]) assert.throws(() => translate('en', 'common.save', args as never), /must be an object/);
});
test('Unknown and prototype keys are rejected', () => {
  for (const key of ['missing', '__proto__', 'constructor', 'toString']) assert.throws(() => translate('en', key as MessageKey), /Unknown translation key/);
});
test('Translators are scoped and do not modify shared language state', () => {
  const en = createTranslator('en'), tr = createTranslator('tr');
  assert.equal(en('common.save'), 'Save');
  assert.equal(tr('common.save'), 'Kaydet');
  assert.equal(en('common.save'), 'Save');
});
test('Bound translators support named parameters', () => assert.equal(createTranslator('tr')('common.lab', {number: '02'}), 'LAB 02'));
test('Catalogs and exposed metadata are frozen', () => {
  for (const object of [EN_MESSAGES, TR_MESSAGES, DE_MESSAGES, SUPPORTED_LANGUAGES, MESSAGE_KEYS, LANGUAGE_METADATA, LANGUAGE_METADATA.en, LANGUAGE_METADATA.tr, LANGUAGE_METADATA.de]) assert.ok(Object.isFrozen(object));
});
test('Translation does not mutate supplied engineering values', () => {
  const data = Object.freeze({completed: 2, total: 3});
  translate('en', 'common.objectives', data);
  translate('tr', 'common.objectives', data);
  assert.deepEqual(data, {completed: 2, total: 3});
});
