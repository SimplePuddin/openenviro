import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localizeEngineeringMessage as localize, engineeringMessageKeys } from '../src/engineeringLocalization.ts';

const keys = engineeringMessageKeys();
test('Engineering localization: catalog has 42 distinct authored messages', () => {
  assert.equal(keys.length, 42);
  assert.equal(new Set(keys).size, 42);
});
for (const [index, key] of keys.entries()) {
  test(`Engineering localization: catalog entry ${index + 1} is available in all three languages`, () => {
    assert.equal(localize('en', key), key);
    for (const lang of ['tr', 'de']) {
      assert.equal(typeof localize(lang, key), 'string');
      assert.ok(localize(lang, key).trim().length > 0);
    }
    assert.notEqual(localize('tr', key), key);
    if (key !== 'Oxidation') assert.notEqual(localize('de', key), key);
  });
}
test('Engineering localization: unknown diagnostic is preserved exactly', () => {
  for (const lang of ['en', 'tr', 'de', null, 42, 'fr']) {
    assert.equal(localize(lang, '  Unexpected case <tag> 123.45  '), '  Unexpected case <tag> 123.45  ');
  }
});
test('Engineering localization: prototype names are not catalog entries', () => {
  for (const key of ['__proto__', 'toString', 'constructor', 'hasOwnProperty']) assert.equal(localize('tr', key), key);
});
test('Engineering localization: no partial replacements in arbitrary diagnostic', () => {
  assert.equal(localize('tr', 'Year 2025 is outside the range'), 'Year 2025 is outside the range');
});
test('Engineering localization: translated warning preserves original spacing', () => {
  assert.equal(localize('tr', '\tCollection period does not overlap the modeled years.\r\n'), '\tGaz toplama dönemi modellenen yıllarla örtüşmüyor.\r\n');
  assert.equal(localize('de', '  '), '  ');
});
test('Engineering localization: baseline wrapper translates a known warning', () => {
  assert.equal(localize('tr', 'Baseline: Collection period does not overlap the modeled years.'), 'Referans: Gaz toplama dönemi modellenen yıllarla örtüşmüyor.');
});
test('Engineering localization: alternative wrapper translates a known warning', () => {
  assert.equal(localize('de', 'Alternative: Collection period does not overlap the modeled years.'), 'Alternative: Der Gaserfassungszeitraum überschneidet sich nicht mit den modellierten Jahren.');
});
test('Engineering localization: nested gas diagnostic is translated', () => {
  const value = 'Baseline: Gas results unavailable: The 50-year post-closure gas horizon exceeds year 9999.';
  assert.equal(localize('tr', value), 'Referans: Gaz sonuçları mevcut değil: Kapanış sonrası 50 yıllık gaz tahmin dönemi 9999 yılını aşıyor.');
  assert.equal(localize('en', value), value);
});
test('Engineering localization: unknown nested diagnostic is never dropped', () => {
  assert.equal(localize('de', 'Baseline: Gas results unavailable: Error 321 <tag>'), 'Referenz: Gasergebnisse nicht verfügbar: Error 321 <tag>');
});
test('Engineering localization: prefix is not treated as a substring rule', () => {
  assert.equal(localize('tr', 'Debug: Baseline: Year'), 'Debug: Baseline: Year');
});
test('Engineering localization: language selection does not leak across calls', () => {
  assert.equal(localize('tr', 'Year'), 'Yıl');
  assert.equal(localize('de', 'Year'), 'Jahr');
  assert.equal(localize('en', 'Year'), 'Year');
  assert.equal(localize('tr', 'Year'), 'Yıl');
});
test('Engineering localization: modifying a returned key list cannot change lookup', () => {
  const copy = engineeringMessageKeys();
  copy.length = 0;
  assert.equal(engineeringMessageKeys().length, 42);
  assert.equal(localize('tr', 'Year'), 'Yıl');
});
test('Engineering localization: unsupported or unresolved languages preserve source', () => {
  for (const lang of [undefined, null, 'tr-TR', 'DE', {}, 1, 'es']) assert.equal(localize(lang, 'Year'), 'Year');
});
test('Engineering localization: repeated wrappers are not recursively interpreted', () => {
  assert.equal(localize('tr', 'Baseline: Alternative: Year'), 'Referans: Alternative: Year');
  assert.equal(localize('tr', 'Gas results unavailable: Gas results unavailable: Year'), 'Gaz sonuçları mevcut değil: Gas results unavailable: Year');
});
test('Engineering localization: technical units and chemical formulas are retained', () => {
  for (const lang of ['tr', 'de']) {
    assert.ok(localize(lang, 'CH₄ generated (m³)').includes('CH₄'));
    assert.ok(localize(lang, 'CH₄ generated (m³)').includes('m³'));
    assert.ok(localize(lang, 'Net climate benefit (tCO₂e)').includes('tCO₂e'));
    assert.ok(localize(lang, 'AR6 corrected 2025 GWP100').includes('GWP100'));
  }
});
