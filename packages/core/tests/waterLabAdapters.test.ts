import test from 'node:test';
import assert from 'node:assert/strict';
import {
  syntheticWaterSettings, replayWaterSettings, createWaterProject,
  type WaterProject, type WaterProvenance
} from '../src/waterProject.ts';
import type { MaterialProject } from '../src/materialProject.ts';
import type { ExpertStatus } from '../src/syntheticExpertDefaults.ts';
import { initialWaterRaw, waterRawFromSettings, waterSettingsFromRaw, waterDraftValue, setWaterDraftValue,
  switchWaterArea, switchWaterTimeStep, enableWaterStage, alignWaterCalendars } from '../../../apps/web/src/waterLabAdapters.ts';
import { createWaterBridge } from '../../../apps/web/src/waterBridge.ts';
import { createMaterialsBridge } from '../../../apps/web/src/materialsBridge.ts';
import { createTransportBridge, type TransportRouteAdapter } from '../../../apps/web/src/transportBridge.ts';
import { createOperationsBridge } from '../../../apps/web/src/operationsBridge.ts';
import { createEngineeringBridge, type EngineeringAdapter } from '../../../apps/web/src/engineeringBridge.ts';
// @ts-ignore Executable canonical material fixture; no numerical reimplementation.
import { materialExample } from '../../../tools/projects/material_vectors.mjs';

const surfacePath = ['hydrology', 'periods', 0, 'surfaces', 0] as const;
const provenance = (): WaterProvenance => ({
  hydrology: { status: 'SYNTHETIC', note: 'Explicit water example' },
  quality: { status: 'EDITED_ASSUMPTIONS', note: 'Supplied concentrations' },
  treatment: { status: 'EDITED_ASSUMPTIONS', note: 'Supplied mass partition' }
});

test('water drafts capture the explicit synthetic example without changing canonical numbers', () => {
  const raw = initialWaterRaw(), before = structuredClone(raw), settings = waterSettingsFromRaw(raw);
  assert.deepEqual(settings, syntheticWaterSettings()); assert.deepEqual(raw, before);
  assert.equal(settings.metadata.climate.kind, 'SYNTHETIC');
  assert.equal(waterDraftValue(raw, [...surfacePath, 'runoffFraction']), '0.2');
  assert.equal(replayWaterSettings(settings).status, 'READY');
});
test('blank water numbers remain missing while explicit zero remains zero', () => {
  for (const blank of ['', '  ']) {
    const raw = setWaterDraftValue(initialWaterRaw(), [...surfacePath, 'precipitationMm'], blank);
    const settings = waterSettingsFromRaw(raw);
    assert.equal(settings.hydrology!.periods[0].surfaces[0].precipitationMm, null);
    assert.equal(replayWaterSettings(settings).status, 'MISSING_INPUT');
  }
  const zero = waterSettingsFromRaw(setWaterDraftValue(initialWaterRaw(), [...surfacePath, 'precipitationMm'], '0'));
  assert.equal(zero.hydrology!.periods[0].surfaces[0].precipitationMm, 0);
  assert.equal(replayWaterSettings(zero).status, 'READY');
});
test('malformed, nonfinite and nonzero-underflow drafts do not coerce to zero', () => {
  for (const text of ['0x10', '0b10', '1.', '1e', '1,2', 'NaN', 'Infinity', '1e309', '1e-400', '1'.repeat(257)]) {
    const raw = setWaterDraftValue(initialWaterRaw(), [...surfacePath, 'precipitationMm'], text);
    assert.throws(() => waterSettingsFromRaw(raw), RangeError, text);
  }
  const raw = setWaterDraftValue(initialWaterRaw(), [...surfacePath, 'precipitationMm'], '  +1.25e2 ');
  assert.equal(waterSettingsFromRaw(raw).hydrology!.periods[0].surfaces[0].precipitationMm, 125);
});
test('raw parsing preserves a finite invalid domain for explicit model feedback', () => {
  const raw = setWaterDraftValue(initialWaterRaw(), [...surfacePath, 'runoffFraction'], '1.01');
  const settings = waterSettingsFromRaw(raw);
  assert.equal(settings.hydrology!.periods[0].surfaces[0].runoffFraction, 1.01);
  assert.equal(replayWaterSettings(settings).status, 'INVALID');
});
test('all supplied fractions round-trip exactly without percentage multiplication', () => {
  for (const value of [0, Number.MIN_VALUE, 1e-320, 2.2250738585072014e-308, 1e-100, Number.EPSILON, .1, .3, .32999999999999996, .33999999999999997, 1 / 3, 1 - Number.EPSILON / 2, 1]) {
    const settings = syntheticWaterSettings();
    for (const p of settings.hydrology!.periods) for (const s of p.surfaces) {
      s.runoffFraction = value; s.drainageFraction = value; s.collectionFraction = value;
    }
    for (const p of settings.treatment!.periods) {
      p.waterRecoveryFraction = value;
      for (const c of p.pollutants) { c.removalFraction = value; c.residualTransferFraction = value; }
    }
    assert.deepEqual(waterSettingsFromRaw(waterRawFromSettings(settings)), settings);
  }
});
test('inactive quality and treatment drafts survive disabling and applying disabled stages', () => {
  let raw = initialWaterRaw();
  raw = setWaterDraftValue(raw, ['quality', 'periods', 0, 'pollutants', 0, 'concentrationMgL'], 'incomplete-local-concentration');
  raw = setWaterDraftValue(raw, ['treatment', 'periods', 0, 'capacityM3PerDay'], 'incomplete-local-capacity');
  raw.qualityEnabled = false; raw.treatmentEnabled = false;
  const settings = waterSettingsFromRaw(raw);
  assert.equal(settings.quality, null); assert.equal(settings.treatment, null);
  assert.equal(replayWaterSettings(settings).status, 'READY');
  const applied = waterRawFromSettings(settings, raw);
  assert.deepEqual(applied.draft.quality, raw.draft.quality); assert.deepEqual(applied.draft.treatment, raw.draft.treatment);
  assert.equal(applied.qualityEnabled, false); assert.equal(applied.treatmentEnabled, false);
  applied.qualityEnabled = true;
  assert.throws(() => waterSettingsFromRaw(applied), RangeError);
});
test('enabling treatment without quality preserves its inputs and reports the missing dependency', () => {
  const raw = initialWaterRaw(); raw.qualityEnabled = false;
  const settings = waterSettingsFromRaw(raw), replay = replayWaterSettings(settings);
  assert.ok(settings.treatment); assert.equal(replay.status, 'MISSING_INPUT'); assert.equal(replay.result, null);
});
test('an explicitly missing quality source remains editable to a supported source', () => {
  const settings = syntheticWaterSettings(); settings.quality!.source = null;
  const raw = waterRawFromSettings(settings);
  assert.equal(replayWaterSettings(waterSettingsFromRaw(raw)).status, 'MISSING_INPUT');
  const changed = setWaterDraftValue(raw, ['quality', 'source'], 'hydrology.collected');
  assert.equal(waterSettingsFromRaw(changed).quality!.source, 'hydrology.collected');
  assert.equal(replayWaterSettings(waterSettingsFromRaw(changed)).status, 'READY');
});
test('area source switching keeps both inactive manual and selected-phase draft strings', () => {
  let raw = setWaterDraftValue(initialWaterRaw(), [...surfacePath, 'area', 'areaM2'], '4312.75');
  raw = switchWaterArea(raw, 0, 0, 'landfill-phase');
  assert.equal(waterDraftValue(raw, [...surfacePath, 'area', 'phase']), '');
  assert.equal(waterSettingsFromRaw(raw).hydrology!.periods[0].surfaces[0].area.kind, 'landfill-phase');
  assert.equal(replayWaterSettings(waterSettingsFromRaw(raw)).status, 'MISSING_INPUT');
  raw = setWaterDraftValue(raw, [...surfacePath, 'area', 'phase'], '03');
  raw = switchWaterArea(raw, 0, 0, 'manual');
  assert.equal(waterDraftValue(raw, [...surfacePath, 'area', 'areaM2']), '4312.75');
  raw = switchWaterArea(raw, 0, 0, 'landfill-phase');
  assert.equal(waterDraftValue(raw, [...surfacePath, 'area', 'phase']), '03');
});
test('applying one area mode replaces only its active value and retains the dormant mode', () => {
  let raw = switchWaterArea(initialWaterRaw(), 0, 0, 'landfill-phase');
  raw = setWaterDraftValue(raw, [...surfacePath, 'area', 'phase'], '7');
  raw = switchWaterArea(raw, 0, 0, 'manual');
  const incoming = syntheticWaterSettings(); incoming.hydrology!.periods[0].surfaces[0].area = { kind: 'manual', areaM2: 777 };
  const next = waterRawFromSettings(incoming, raw);
  assert.equal(waterDraftValue(next, [...surfacePath, 'area', 'areaM2']), '777');
  assert.equal(waterDraftValue(switchWaterArea(next, 0, 0, 'landfill-phase'), [...surfacePath, 'area', 'phase']), '7');
  assert.equal(waterDraftValue(raw, [...surfacePath, 'area', 'areaM2']), '1000');
});
test('monthly-to-annual-to-monthly switches retain the exact dormant month strings', () => {
  let raw = setWaterDraftValue(initialWaterRaw(), ['hydrology', 'periods', 0, 'month'], '02');
  raw = setWaterDraftValue(raw, ['hydrology', 'periods', 1, 'month'], '03');
  const annual = switchWaterTimeStep(raw, 'annual');
  assert.equal(waterDraftValue(annual, ['hydrology', 'periods', 0, 'month']), '');
  const monthly = switchWaterTimeStep(annual, 'monthly');
  assert.equal(waterDraftValue(monthly, ['hydrology', 'periods', 0, 'month']), '02');
  assert.equal(waterDraftValue(monthly, ['hydrology', 'periods', 1, 'month']), '03');
  assert.equal(waterDraftValue(raw, ['hydrology', 'periods', 0, 'month']), '02');
});
test('annual imports preserve dormant local months while monthly imports replace them explicitly', () => {
  let raw = setWaterDraftValue(initialWaterRaw(), ['hydrology', 'periods', 0, 'month'], '07');
  raw = setWaterDraftValue(raw, ['hydrology', 'periods', 1, 'month'], '08');
  const incoming = syntheticWaterSettings(); incoming.hydrology!.timeStep = 'annual';
  for (const stage of [incoming.hydrology, incoming.quality, incoming.treatment]) for (const [i, p] of stage!.periods.entries()) { p.year = 2024 + i; p.month = null; }
  const applied = waterRawFromSettings(incoming, raw), monthly = switchWaterTimeStep(applied, 'monthly');
  assert.equal(waterDraftValue(monthly, ['hydrology', 'periods', 0, 'month']), '07');
  assert.equal(waterDraftValue(monthly, ['hydrology', 'periods', 1, 'month']), '08');
  const replaced = waterRawFromSettings(syntheticWaterSettings(), applied);
  assert.equal(waterDraftValue(replaced, ['hydrology', 'periods', 0, 'month']), '2');
});
test('calendar alignment is explicit, does not invent periods, and preserves other inputs', () => {
  let raw = setWaterDraftValue(initialWaterRaw(), ['hydrology', 'periods', 0, 'year'], '2028');
  raw = setWaterDraftValue(raw, ['hydrology', 'periods', 0, 'month'], '04');
  const before = structuredClone(raw), next = alignWaterCalendars(raw);
  assert.equal(waterDraftValue(next, ['quality', 'periods', 0, 'year']), '2028');
  assert.equal(waterDraftValue(next, ['treatment', 'periods', 0, 'month']), '04');
  assert.equal(next.draft.quality!.periods.length, before.draft.quality!.periods.length);
  assert.deepEqual(next.draft.hydrology, before.draft.hydrology); assert.deepEqual(raw, before);
});
test('unchanged stage disable/enable preserves every exact raw value without creating a cache', () => {
  let raw = setWaterDraftValue(initialWaterRaw(), ['quality', 'periods', 1, 'pollutants', 0, 'concentrationMgL'], ' +8.00e2 ');
  raw = setWaterDraftValue(raw, ['treatment', 'periods', 1, 'capacityM3PerDay'], 'unfinished capacity');
  const before = structuredClone(raw);
  for (const stage of ['quality', 'treatment'] as const) {
    const off = enableWaterStage(raw, stage, false), on = enableWaterStage(off, stage, true);
    assert.deepEqual(on, before); assert.equal(Object.hasOwn(on, 'stageCache'), false);
  }
  assert.deepEqual(raw, before);
});
test('enabling stages after a longer hydrology-only import exposes blank new period inputs', () => {
  const incoming = syntheticWaterSettings(), third = structuredClone(incoming.hydrology!.periods[1]);
  third.month = 4; incoming.hydrology!.periods.push(third); incoming.quality = null; incoming.treatment = null;
  const raw = waterRawFromSettings(incoming, initialWaterRaw()), before = structuredClone(raw);
  assert.equal(raw.draft.quality!.periods.length, 2); assert.equal(raw.draft.treatment!.periods.length, 2);
  let next = enableWaterStage(raw, 'quality', true);
  assert.equal(next.draft.quality!.periods.length, 3); assert.equal(next.treatmentEnabled, false);
  assert.deepEqual(next.draft.quality!.periods[2], { year: '2024', month: '4', pollutants: [{ id: 'COD', concentrationMgL: '' }, { id: 'NH3-N', concentrationMgL: '' }] });
  next = enableWaterStage(next, 'treatment', true);
  assert.deepEqual(next.draft.treatment!.periods[2], { year: '2024', month: '4', capacityM3PerDay: '', operatingDays: '', waterRecoveryFraction: '', pollutants: [{ id: 'COD', removalFraction: '', residualTransferFraction: '' }, { id: 'NH3-N', removalFraction: '', residualTransferFraction: '' }] });
  assert.equal(replayWaterSettings(waterSettingsFromRaw(next)).status, 'MISSING_INPUT');
  assert.deepEqual(next.draft.hydrology, before.draft.hydrology); assert.deepEqual(raw, before);
  for (const [i] of next.draft.quality!.periods[2].pollutants.entries()) next = setWaterDraftValue(next, ['quality', 'periods', 2, 'pollutants', i, 'concentrationMgL'], '0');
  for (const key of ['capacityM3PerDay', 'operatingDays', 'waterRecoveryFraction']) next = setWaterDraftValue(next, ['treatment', 'periods', 2, key], '0');
  for (const [i] of next.draft.treatment!.periods[2].pollutants.entries()) for (const key of ['removalFraction', 'residualTransferFraction']) next = setWaterDraftValue(next, ['treatment', 'periods', 2, 'pollutants', i, key], '0');
  assert.equal(replayWaterSettings(waterSettingsFromRaw(next)).status, 'READY');
});
test('shorter and annual hydrology activation retains surplus drafts for later reactivation', () => {
  let raw = setWaterDraftValue(initialWaterRaw(), ['quality', 'periods', 1, 'pollutants', 0, 'concentrationMgL'], ' 8e2 ');
  raw = setWaterDraftValue(raw, ['treatment', 'periods', 1, 'waterRecoveryFraction'], '0.80000000000000004');
  const before = structuredClone(raw), incoming = syntheticWaterSettings();
  incoming.hydrology!.timeStep = 'annual'; incoming.hydrology!.periods.length = 1; incoming.hydrology!.periods[0].month = null; incoming.quality = null; incoming.treatment = null;
  let next = enableWaterStage(enableWaterStage(waterRawFromSettings(incoming, raw), 'quality', true), 'treatment', true);
  assert.equal(next.draft.quality!.periods.length, 1); assert.equal(next.draft.treatment!.periods.length, 1);
  assert.equal(next.draft.quality!.periods[0].month, ''); assert.equal(next.draft.treatment!.periods[0].month, '');
  assert.ok(next.stageCache?.quality?.periods[1]); assert.ok(next.stageCache?.treatment?.periods[1]);
  const restored = syntheticWaterSettings(); restored.quality = null; restored.treatment = null;
  next = enableWaterStage(enableWaterStage(waterRawFromSettings(restored, next), 'quality', true), 'treatment', true);
  assert.deepEqual(next.draft.quality, before.draft.quality); assert.deepEqual(next.draft.treatment, before.draft.treatment);
  assert.equal(next.stageCache, undefined); assert.deepEqual(raw, before);
});
test('treatment aligns by pollutant identity, leaves new coefficients blank and restores removed identities', () => {
  let raw = setWaterDraftValue(initialWaterRaw(), ['treatment', 'periods', 0, 'pollutants', 0, 'removalFraction'], '0.90000000000000002');
  const before = structuredClone(raw), incoming = syntheticWaterSettings(); incoming.treatment = null;
  for (const p of incoming.quality!.periods) p.pollutants = [p.pollutants[1], { id: 'custom-solute', concentrationMgL: 1 }];
  let next = enableWaterStage(waterRawFromSettings(incoming, raw), 'treatment', true);
  assert.deepEqual(next.draft.treatment!.periods[0].pollutants, [before.draft.treatment!.periods[0].pollutants[1], { id: 'custom-solute', removalFraction: '', residualTransferFraction: '' }]);
  assert.equal(next.stageCache!.treatment!.pollutants[0][0].id, 'COD');
  const originalIds = syntheticWaterSettings(); originalIds.treatment = null;
  next = enableWaterStage(waterRawFromSettings(originalIds, next), 'treatment', true);
  assert.deepEqual(next.draft.treatment!.periods[0].pollutants, before.draft.treatment!.periods[0].pollutants);
  assert.equal(next.stageCache!.treatment!.pollutants[0][0].id, 'custom-solute');
  assert.deepEqual(raw, before);
});
test('quality activation fills an absent parameter in another period with blank concentration', () => {
  const raw = initialWaterRaw(); raw.qualityEnabled = false; raw.treatmentEnabled = false;
  raw.draft.quality!.periods[1].pollutants = [raw.draft.quality!.periods[1].pollutants[1]];
  const next = enableWaterStage(raw, 'quality', true);
  assert.deepEqual(next.draft.quality!.periods[1].pollutants, [{ id: 'COD', concentrationMgL: '' }, { id: 'NH3-N', concentrationMgL: '80' }]);
  assert.equal(replayWaterSettings(waterSettingsFromRaw(next)).status, 'MISSING_INPUT');
});
test('activation creates empty editable stage rows without inventing a source or numerical assumptions', () => {
  const raw = initialWaterRaw(); raw.draft.quality = null; raw.draft.treatment = null; raw.qualityEnabled = false; raw.treatmentEnabled = false;
  const next = enableWaterStage(enableWaterStage(raw, 'quality', true), 'treatment', true);
  assert.equal(next.draft.quality!.source, null);
  assert.deepEqual(next.draft.quality!.periods[0], { year: '2024', month: '2', pollutants: [] });
  assert.deepEqual(next.draft.treatment!.periods[0], { year: '2024', month: '2', capacityM3PerDay: '', operatingDays: '', waterRecoveryFraction: '', pollutants: [] });
  assert.equal(replayWaterSettings(waterSettingsFromRaw(next)).status, 'MISSING_INPUT');
  raw.draft.hydrology = null;
  assert.equal(enableWaterStage(raw, 'quality', true).draft.quality, null);
});
test('enabling treatment keeps disabled quality dormant and reports its missing dependency', () => {
  const raw = initialWaterRaw(); raw.qualityEnabled = false; raw.treatmentEnabled = false;
  const next = enableWaterStage(raw, 'treatment', true);
  assert.equal(next.qualityEnabled, false); assert.deepEqual(next.draft.quality, raw.draft.quality);
  assert.equal(replayWaterSettings(waterSettingsFromRaw(next)).status, 'MISSING_INPUT');
});
test('quality activation also aligns an already enabled treatment stage with explicit new identities', () => {
  const raw = initialWaterRaw(); raw.qualityEnabled = false;
  for (const p of raw.draft.quality!.periods) p.pollutants[0].id = 'explicit-new-id';
  const next = enableWaterStage(raw, 'quality', true);
  assert.equal(next.treatmentEnabled, true);
  assert.deepEqual(next.draft.treatment!.periods[0].pollutants[0], { id: 'explicit-new-id', removalFraction: '', residualTransferFraction: '' });
  assert.equal(next.stageCache!.treatment!.pollutants[0][0].id, 'COD');
});
test('activation rejects unsupported stages and over-limit expansion without changing the input', () => {
  const raw = initialWaterRaw(), before = structuredClone(raw);
  assert.throws(() => enableWaterStage(raw, 'invalid' as 'quality', true), RangeError);
  assert.deepEqual(raw, before);
  const large = initialWaterRaw(); large.treatmentEnabled = false;
  large.draft.hydrology!.periods = Array.from({ length: 1200 }, () => structuredClone(large.draft.hydrology!.periods[0]));
  large.draft.quality!.periods[0].pollutants = Array.from({ length: 11 }, (_, i) => ({ id: 'p' + i, concentrationMgL: '1' }));
  const unchanged = structuredClone(large);
  assert.throws(() => enableWaterStage(large, 'quality', true), /cell limit/);
  assert.deepEqual(large, unchanged);
});
test('water draft paths cannot mutate prototypes, containers, array lengths or absent controls', () => {
  const raw = initialWaterRaw(), before = structuredClone(raw);
  for (const path of [[], ['__proto__', 'polluted'], ['constructor', 'prototype'], [...surfacePath, 'missing'], ['hydrology', 'periods', 99, 'year'], ['hydrology'], ['hydrology', 'periods'], ['hydrology', 'periods', 'length']]) {
    assert.throws(() => setWaterDraftValue(raw, path, '0'), RangeError, path.join('.'));
  }
  assert.deepEqual(raw, before); assert.equal(waterDraftValue(raw, ['__proto__']), undefined);
  assert.equal(Object.hasOwn(Object.prototype, 'polluted'), false);
});
test('applying/capturing raw settings never aliases imported metadata or identifiers', () => {
  const settings = syntheticWaterSettings(), before = structuredClone(settings);
  settings.metadata.climate.citation = '<script>literal</script> 東京';
  const raw = waterRawFromSettings(settings), captured = waterSettingsFromRaw(raw);
  assert.equal(captured.metadata.climate.citation, settings.metadata.climate.citation);
  captured.metadata.climate.citation = 'edited';
  assert.notEqual(raw.draft.metadata.climate.citation, captured.metadata.climate.citation);
  assert.deepEqual(settings.hydrology, before.hydrology);
});

function slot<T>(name: string, input: T, events: string[], status: ExpertStatus = 'SYNTHETIC') {
  let state = { input: structuredClone(input) as T | null, raw: ' invalid dormant ' + name, status, selection: 'original' }, fail = false;
  const adapter: EngineeringAdapter<T> = {
    read: () => ({ input: state.input, status: state.status, token: JSON.stringify(state) }),
    prepare: value => {
      if (fail) throw new Error('Rejected ' + name);
      const before = structuredClone(state), after = { ...structuredClone(state), input: structuredClone(value), status: 'EDITED_ASSUMPTIONS' as ExpertStatus };
      return { nextToken: JSON.stringify(after), apply: () => { state = after; events.push(name); }, restore: () => { state = before; events.push('restore-' + name); } };
    }
  };
  return { adapter, read: () => structuredClone(state), invalid: () => { state.input = null; }, reject: () => { fail = true; },
    edit: (kind: 'raw' | 'selection' | 'status' = 'raw') => { if (kind === 'raw') state.raw += '!'; else if (kind === 'selection') state.selection += '!'; else state.status = state.status === 'SYNTHETIC' ? 'EDITED_ASSUMPTIONS' : 'SYNTHETIC'; } };
}
function setup() {
  const material: MaterialProject = materialExample(), settings = syntheticWaterSettings(), initial = createWaterProject(material, settings, provenance());
  const events: string[] = [], engineering = createEngineeringBridge(), operations = createOperationsBridge(engineering), transport = createTransportBridge(operations), materials = createMaterialsBridge(transport), bridge = createWaterBridge(materials), o = material.transport.operations;
  const slots = { landfill: slot('landfill', o.engineering.landfill, events), gas: slot('gas', o.engineering.gas, events),
    fleet: slot('fleet', o.fleet, events), economics: slot('economics', o.economics, events), compost: slot('compost', o.compost, events),
    routes: slot('routes', material.transport.routes, events), physical: slot('physical', material.physical, events),
    elemental: slot('elemental', material.elemental, events, 'HISTORICAL_REFERENCE'), biodegradability: slot('biodegradability', material.biodegradability, events),
    water: slot('water', settings, events, 'EDITED_ASSUMPTIONS') };
  engineering.registerLandfill(slots.landfill.adapter); engineering.registerGas(slots.gas.adapter);
  operations.registerFleet(slots.fleet.adapter); operations.registerEconomics(slots.economics.adapter); operations.registerCompost(slots.compost.adapter);
  const routeAdapter: TransportRouteAdapter = { prepare: slots.routes.adapter.prepare, read: () => { const r = slots.routes.adapter.read(); return { input: r.input, token: r.token, statuses: { hcs: r.status, scs: r.status, transfer: r.status } }; } };
  transport.registerRoutes(routeAdapter); materials.registerPhysical(slots.physical.adapter); materials.registerElemental(slots.elemental.adapter); materials.registerBiodegradability(slots.biodegradability.adapter); bridge.register(slots.water.adapter);
  return { initial, settings, events, materials, bridge, slots, snapshot: () => Object.fromEntries(Object.entries(slots).map(([key, v]) => [key, v.read()])) };
}
const groups = ['landfill', 'gas', 'fleet', 'economics', 'compost', 'routes', 'physical', 'elemental', 'biodegradability', 'water'] as const;
test('water bridge captures actual canonical inputs and all upstream tokens without aliasing', () => {
  const s = setup(), capture = s.bridge.capture();
  assert.deepEqual(capture.settings, s.settings); assert.equal(capture.status, 'EDITED_ASSUMPTIONS');
  assert.deepEqual(capture.tokens, s.bridge.tokens());
  capture.settings.metadata.climate.note = 'external edit'; assert.notEqual(s.bridge.capture().settings.metadata.climate.note, 'external edit');
  capture.materials.settings.physical.components[0].fraction = .99;
  assert.notEqual(s.materials.capture().settings.physical.components[0].fraction, .99);
});
test('water bridge requires a valid mounted adapter and stale cleanup cannot unregister its replacement', () => {
  const s = setup(), bridge = createWaterBridge(s.materials);
  assert.throws(() => bridge.capture(), /not ready/);
  const clean = bridge.register(s.slots.water.adapter); bridge.register({ ...s.slots.water.adapter }); clean();
  assert.doesNotThrow(() => bridge.capture()); s.slots.water.invalid();
  assert.throws(() => bridge.capture(), /Correct/); assert.equal(typeof bridge.tokens().water, 'string');
});
test('lazy water registration resolves all waiting callers and preserves the loading request', async () => {
  const s = setup(), bridge = createWaterBridge(s.materials); let notices = 0;
  const unsubscribe = bridge.subscribeLoading(() => { notices++; });
  assert.equal(bridge.isRequested(), false);
  const first = bridge.ensureLoaded(), second = bridge.ensureLoaded();
  assert.equal(bridge.isRequested(), true); assert.equal(notices, 2);
  bridge.register(s.slots.water.adapter); await Promise.all([first, second]);
  await bridge.ensureLoaded(); assert.equal(notices, 2); unsubscribe();
});
for (const group of groups) test(`water transaction: rejected ${group} preparation writes no model or city`, () => {
  const s = setup(), before = s.snapshot(); s.slots[group].reject();
  assert.throws(() => s.bridge.prepare(s.initial, s.bridge.tokens()), /Rejected/);
  assert.deepEqual(s.snapshot(), before); assert.deepEqual(s.events, []);
});
for (const group of groups) test(`water transaction: later ${group} raw edits block both commit and revert`, () => {
  const s = setup(), plan = s.bridge.prepare(s.initial, s.bridge.tokens()); s.slots[group].edit(); const before = s.snapshot();
  assert.throws(() => plan.commit(() => s.events.push('city')), /changed/); assert.deepEqual(s.snapshot(), before); assert.deepEqual(s.events, []);
  const z = setup(), applied = z.bridge.prepare(z.initial, z.bridge.tokens()); applied.commit(() => z.events.push('city'));
  z.slots[group].edit(); const after = z.snapshot(), count = z.events.length;
  assert.throws(() => applied.revert(() => z.events.push('old-city')), /changed/);
  assert.deepEqual(z.snapshot(), after); assert.equal(z.events.length, count);
});
test('water transaction guards source status/selection edits even if all numbers stay identical', () => {
  for (const kind of ['selection', 'status'] as const) {
    const s = setup(), plan = s.bridge.prepare(s.initial, s.bridge.tokens()); s.slots.water.edit(kind);
    assert.throws(() => plan.commit(() => {}), /changed/); assert.deepEqual(s.events, []);
  }
});
test('a different city or revision rejection occurs before any laboratory write', () => {
  const s = setup(), before = s.snapshot(), plan = s.bridge.prepare(s.initial, s.bridge.tokens());
  assert.throws(() => plan.commit(() => { throw new Error('Different city revision'); }), /city revision/);
  assert.deepEqual(s.snapshot(), before); assert.deepEqual(s.events, []);
  plan.commit(() => s.events.push('city')); const after = s.snapshot(), count = s.events.length;
  assert.throws(() => plan.revert(() => { throw new Error('Changed city before revert'); }), /Changed city/);
  assert.deepEqual(s.snapshot(), after); assert.equal(s.events.length, count);
});
test('one combined application repairs invalid water drafts and restores all ten exact snapshots once', () => {
  const s = setup(); s.slots.water.invalid(); const before = s.snapshot();
  const next: WaterProject = structuredClone(s.initial); next.hydrology!.periods[0].surfaces[0].precipitationMm = 111;
  const plan = s.bridge.prepare(next, s.bridge.tokens()); plan.commit(() => s.events.push('city'));
  assert.deepEqual(s.events, ['city', 'water', 'physical', 'elemental', 'biodegradability', 'routes', 'fleet', 'economics', 'compost', 'landfill', 'gas']);
  assert.deepEqual(s.bridge.tokens(), plan.nextTokens);
  assert.equal(s.bridge.capture().settings.hydrology!.periods[0].surfaces[0].precipitationMm, 111);
  assert.throws(() => plan.commit(() => {}), /already applied/);
  plan.revert(() => s.events.push('old-city')); assert.deepEqual(s.snapshot(), before);
  assert.throws(() => plan.revert(() => {}), /No water/);
});
test('stale inspection tokens cannot even prepare a water application', () => {
  const s = setup(), captured = s.bridge.tokens(); s.slots.water.edit();
  assert.throws(() => s.bridge.prepare(s.initial, captured), /changed/); assert.deepEqual(s.events, []);
});
