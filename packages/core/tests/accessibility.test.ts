import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accessibilityCopy, preferredScrollBehavior, focusNavigationTarget, validWasteDraftNumber } from '../../../apps/web/src/accessibility.ts'

for (const [lang, label] of [['en','Skip to engineering labs'],['tr','Mühendislik laboratuvarlarına geç'],['de','Zu den Ingenieurlaboren springen']]) {
  test(`Accessibility skip label: ${lang}`, () => assert.equal(accessibilityCopy(lang).skipLabs, label))
}
test('Accessibility copy falls back to English for unknown and prototype keys', () => {
  for (const value of [null, undefined, 'fr', '__proto__', 'constructor', 5, {}]) assert.equal(accessibilityCopy(value).skipLabs, 'Skip to engineering labs')
})
test('Accessibility copy cannot be mutated', () => assert.ok(Object.isFrozen(accessibilityCopy('tr'))))
test('Reduced motion makes explicit scrolling instant', () => assert.equal(preferredScrollBehavior(true), 'instant'))
test('Default explicit scrolling remains smooth', () => assert.equal(preferredScrollBehavior(false), 'smooth'))
test('Missing skip target preserves native fallback', () => assert.equal(focusNavigationTarget(null, true), false))
for (const reduced of [false, true]) test(`Skip navigation focuses before scrolling: reduced=${reduced}`, () => {
  const calls: unknown[] = []
  const target = { focus: (options: FocusOptions) => { calls.push(['focus', options]) }, scrollIntoView: (options: ScrollIntoViewOptions) => { calls.push(['scroll', options]) } }
  assert.equal(focusNavigationTarget(target, reduced), true)
  assert.deepEqual(calls, [['focus', {preventScroll:true}], ['scroll', {behavior: reduced ? 'instant' : 'smooth', block:'start'}]])
})
test('Waste draft: empty and whitespace inputs are invalid rather than zero', () => {
  for (const value of ['', ' ', '\t']) for (const integer of [false,true]) assert.equal(validWasteDraftNumber(value, integer), false)
})
test('Waste draft: population requires a nonnegative safe integer', () => {
  for (const value of ['0','1990578','1e3']) assert.equal(validWasteDraftNumber(value, true), true)
  for (const value of ['-1','1.1','9007199254740992','Infinity','NaN','abc']) assert.equal(validWasteDraftNumber(value, true), false)
})
test('Waste draft: rate allows nonnegative finite fractional values', () => {
  for (const value of ['0','0.1','1.1','1e3']) assert.equal(validWasteDraftNumber(value, false), true)
  for (const value of ['-0.1','Infinity','NaN','1e309','abc']) assert.equal(validWasteDraftNumber(value, false), false)
})
test('Waste draft validation agrees with the original form predicates', () => {
  for (const p of ['',' ','0','-1','1.2','1990578','Infinity','NaN','9007199254740992']) {
    for (const r of ['',' ','0','-1','1.1','1e309','NaN']) {
      const old = p.trim() !== '' && r.trim() !== '' && Number.isSafeInteger(Number(p)) && Number.isFinite(Number(r)) && Number(p) >= 0 && Number(r) >= 0
      assert.equal(validWasteDraftNumber(p,true) && validWasteDraftNumber(r,false), old)
    }
  }
})
