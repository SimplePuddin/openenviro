import test from 'node:test';
import assert from 'node:assert/strict';
import { syntheticWaterSettings, replayWaterSettings, WATER_MODEL_ID, WATER_MODEL_FINGERPRINT,
  type WaterSettings, type WaterStageResult, type WaterPhaseArea } from '../src/waterProject.ts';
import { waterHtmlReport, waterCsvReport } from '../../../apps/web/src/waterReport.ts';
import { waterInputRows, waterResultRows, waterReviewRows, waterReviewLabel, waterReviewValue, waterComparisonKey } from '../../../apps/web/src/waterReview.ts';
import { waterText, type WaterLanguage } from '../../../apps/web/src/waterCopy.ts';

function calculated(settings = syntheticWaterSettings(), phases: WaterPhaseArea[] | null = null): WaterStageResult {
  const replay = replayWaterSettings(settings, phases);
  assert.equal(replay.status, 'READY', JSON.stringify(replay.issues)); assert.ok(replay.result); return replay.result;
}
function leaves(value: unknown, path = ''): [string, unknown][] {
  return value !== null && typeof value === 'object'
    ? Object.entries(value).flatMap(([key, v]) => leaves(v, path ? path + '.' + key : key)) : [[path, value]];
}
function parseCsv(csv: string): string[][] {
  assert.ok(csv.startsWith('\ufeff'));
  const text = csv.slice(1), result: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted;
    } else if (c === ',' && !quoted) { row.push(cell); cell = ''; }
    else if (c === '\r' && text[i + 1] === '\n' && !quoted) { row.push(cell); result.push(row); row = []; cell = ''; i++; }
    else cell += c;
  }
  assert.equal(quoted, false); assert.equal(cell, ''); assert.equal(row.length, 0); return result;
}
function reportLeaves(settings: WaterSettings, result: WaterStageResult) {
  return [...leaves(settings, 'input'), ...(['hydrology', 'quality', 'treatment', 'source'] as const).flatMap(stage => leaves(result[stage], 'result.' + stage))];
}

test('water review retains every canonical input, source and result leaf exactly once', () => {
  const settings = syntheticWaterSettings(), result = calculated(settings);
  assert.deepEqual(waterInputRows(settings).map(r => [r.path, r.value]), leaves(settings));
  for (const stage of ['hydrology', 'quality', 'treatment', 'source'] as const) {
    const rows = waterResultRows(result, stage);
    assert.deepEqual(rows.map(r => [r.path, r.value]), leaves(result[stage], stage));
    assert.equal(new Set(rows.map(r => r.path)).size, rows.length);
    assert.ok(rows.every(r => r.unit.length > 0));
  }
});
test('water report includes all periods, all surfaces, every constituent and both aggregate levels', () => {
  const settings = syntheticWaterSettings(), result = calculated(settings), html = waterHtmlReport(settings, result, 'en');
  const bodies = [...html.matchAll(/<tbody>(.*?)<\/tbody>/gs)].map(match => match[1]);
  assert.equal(bodies.length, 5);
  assert.equal(bodies.reduce((sum, body) => sum + (body.match(/<tr>/g) ?? []).length, 0), reportLeaves(settings, result).length);
  assert.ok(html.includes(WATER_MODEL_ID)); assert.ok(html.includes(WATER_MODEL_FINGERPRINT));
  const csv = parseCsv(waterCsvReport(settings, result));
  assert.deepEqual(csv[0], ['field', 'value', 'unit']);
  assert.equal(csv.length - 1, reportLeaves(settings, result).length);
  assert.ok(csv.some(r => r[0] === 'result.hydrology.rows.1.surfaces.1.finalStorageM3'));
  assert.ok(csv.some(r => r[0] === 'result.quality.rows.1.pollutants.1.loadKg'));
  assert.ok(csv.some(r => r[0] === 'result.treatment.annual.0.pollutants.1.residualLoadKg'));
});
test('HTML report denies scripts, network resources, forms and base-URL replacement', () => {
  const settings = syntheticWaterSettings(), html = waterHtmlReport(settings, calculated(settings), 'en');
  assert.match(html, /Content-Security-Policy/); assert.match(html, /default-src 'none'/);
  assert.match(html, /base-uri 'none'/); assert.match(html, /form-action 'none'/);
  assert.doesNotMatch(html, /<(script|iframe|img|svg|link|form|base)\b/i);
  assert.match(html, /@media print/);
  assert.match(html, /HELP/); assert.match(html, /assumptions|supplied/);
});
test('HTML escaping covers climate metadata and arbitrary surface/pollutant labels', () => {
  const settings = syntheticWaterSettings();
  settings.metadata.climate.citation = '<script>alert("x")</script> & \'quoted\'';
  settings.metadata.climate.note = '<svg onload=alert(1)>literal</svg>';
  const surfaceId = '<img src=x onerror=alert(1)>', pollutantId = '"><script>literal</script>';
  settings.hydrology!.surfaces[0].id = surfaceId;
  for (const p of settings.hydrology!.periods) p.surfaces[0].id = surfaceId;
  for (const stage of [settings.quality, settings.treatment]) for (const p of stage!.periods) p.pollutants[0].id = pollutantId;
  const result = calculated(settings), html = waterHtmlReport(settings, result, 'en');
  assert.doesNotMatch(html, /<script|<img|<svg|onload="/i);
  assert.match(html, /&lt;script&gt;/); assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /&amp;/); assert.match(html, /&quot;/); assert.match(html, /&#39;/);
});
test('unsupported or attribute-injection report locales are rejected before rendering', () => {
  const settings = syntheticWaterSettings(), result = calculated(settings);
  for (const language of ['xx', 'en" onload="alert(1)', '<script>'] as unknown as WaterLanguage[]) {
    assert.throws(() => waterHtmlReport(settings, result, language), RangeError);
  }
});
for (const language of ['en', 'tr', 'de'] as const) test(`water report localizes its own labels but preserves user text: ${language}`, () => {
  const settings = syntheticWaterSettings(); settings.metadata.climate.location = 'active';
  for (const p of settings.quality!.periods) p.pollutants[0].id = 'Food';
  for (const p of settings.treatment!.periods) p.pollutants[0].id = 'Food';
  const result = calculated(settings), html = waterHtmlReport(settings, result, language);
  assert.ok(html.includes(`<html lang="${language}">`)); assert.ok(html.includes(waterText(language, 'hydrology')));
  assert.match(html, />Food<\/td>/); assert.match(html, />active<\/td>/);
  const row = waterInputRows(settings).find(r => r.path === 'metadata.climate.location')!;
  assert.equal(waterReviewValue(language, row), 'active');
  assert.ok(waterReviewLabel(language, ['hydrology', 'periods', '0', 'year']).includes('1'));
});
test('CSV preserves quotes, commas, nonformula line breaks, Unicode and exact canonical numbers', () => {
  const settings = syntheticWaterSettings(); settings.metadata.climate.note = 'Line one, "quoted"\r\nLine two — İstanbul 東京';
  settings.hydrology!.periods[0].surfaces[0].runoffFraction = .32999999999999996;
  const result = calculated(settings), before = JSON.stringify({ settings, result });
  const csv = parseCsv(waterCsvReport(settings, result)), rows = new Map(csv.slice(1).map(row => [row[0], row]));
  assert.equal(rows.get('input.metadata.climate.note')![1], settings.metadata.climate.note);
  assert.equal(Number(rows.get('input.hydrology.periods.0.surfaces.0.runoffFraction')![1]), .32999999999999996);
  for (const [path, value] of reportLeaves(settings, result)) {
    const row = rows.get(path); assert.ok(row, path);
    if (typeof value === 'number') assert.equal(Number(row[1]), value, path);
  }
  assert.equal(JSON.stringify({ settings, result }), before);
});
for (const text of ['=SUM(1,2)', '+1+1', '-10+20', '@SUM(1,2)', '\t=HYPERLINK("https://invalid.example")', '\r=1+1', '\n=1+1', '  =1+1', ' \t@SUM(1,2)']) {
  test(`CSV text formula neutralization: ${JSON.stringify(text)}`, () => {
    const settings = syntheticWaterSettings(); settings.metadata.climate.note = text;
    const result = calculated(settings), csv = parseCsv(waterCsvReport(settings, result));
    const row = csv.find(r => r[0] === 'input.metadata.climate.note')!;
    assert.equal(row[1], "'" + text);
  });
}
test('CSV negative numerical storage changes stay numbers while negative-looking source text is escaped', () => {
  const settings = syntheticWaterSettings(); settings.hydrology!.surfaces[0].initialStorageM3 = 1000;
  settings.metadata.climate.note = '-123';
  const result = calculated(settings), csv = parseCsv(waterCsvReport(settings, result));
  const numeric = csv.find(r => r[0] === 'result.hydrology.rows.0.storageChangeM3')!;
  assert.ok(result.hydrology.rows[0].storageChangeM3 < 0);
  assert.equal(numeric[1], String(result.hydrology.rows[0].storageChangeM3)); assert.ok(!numeric[1].startsWith("'"));
  assert.equal(csv.find(r => r[0] === 'input.metadata.climate.note')![1], "'-123");
});
test('null and zero stay distinct in review, HTML and CSV', () => {
  const settings = syntheticWaterSettings(), result = calculated(settings);
  const nullRow = waterResultRows(result, 'source').find(r => r.path === 'source.areaBindings.0.phase')!;
  const zeroRow = waterInputRows(settings).find(r => r.path === 'hydrology.surfaces.1.initialStorageM3')!;
  assert.equal(nullRow.value, null); assert.equal(zeroRow.value, 0);
  assert.equal(waterReviewValue('en', nullRow), waterText('en', 'none')); assert.equal(waterReviewValue('en', zeroRow), '0');
  const csv = parseCsv(waterCsvReport(settings, result));
  assert.equal(csv.find(r => r[0] === 'result.source.areaBindings.0.phase')![1], '');
  assert.equal(csv.find(r => r[0] === 'input.hydrology.surfaces.1.initialStorageM3')![1], '0');
});
test('disabled stages are represented as null rather than fabricated all-zero calculations', () => {
  const settings = syntheticWaterSettings(); settings.quality = null; settings.treatment = null;
  const result = calculated(settings); assert.equal(result.quality, null); assert.equal(result.treatment, null);
  assert.deepEqual(waterResultRows(result, 'quality').map(r => [r.path, r.value]), [['quality', null]]);
  const csv = parseCsv(waterCsvReport(settings, result));
  assert.equal(csv.find(r => r[0] === 'result.treatment')![1], '');
  assert.ok(!csv.some(r => r[0].startsWith('result.treatment.rows')));
});
test('review and exports reject nonfinite or unsupported leaf values instead of printing them', () => {
  for (const value of [NaN, Infinity, undefined, () => 0]) assert.throws(() => waterReviewRows({ value }), RangeError);
  const settings = syntheticWaterSettings(), result = calculated(settings);
  result.hydrology.rows[0].precipitationM3 = NaN;
  assert.throws(() => waterHtmlReport(settings, result, 'en'), RangeError);
  assert.throws(() => waterCsvReport(settings, result), RangeError);
});
test('comparison allows explicitly changed numeric assumptions for the same calendar and sources', () => {
  const settings = syntheticWaterSettings(), original = calculated(settings), changed = structuredClone(settings);
  changed.hydrology!.periods[0].surfaces[0].precipitationMm = 125;
  changed.quality!.periods[0].pollutants[0].concentrationMgL = 950;
  const next = calculated(changed);
  assert.equal(waterComparisonKey(settings, original), waterComparisonKey(changed, next));
  assert.notEqual(original.hydrology.totals.precipitationM3, next.hydrology.totals.precipitationM3);
});
test('comparison rejects mismatched time bases, calendar periods and selected water sources', () => {
  const settings = syntheticWaterSettings(), key = waterComparisonKey(settings, calculated(settings));
  for (const change of [
    (s: WaterSettings) => { for (const stage of [s.hydrology, s.quality, s.treatment]) for (const p of stage!.periods) p.year = p.year! + 1; },
    (s: WaterSettings) => { s.hydrology!.timeStep = 'annual'; for (const stage of [s.hydrology, s.quality, s.treatment]) for (const [i, p] of stage!.periods.entries()) { p.year = 2024 + i; p.month = null; } },
    (s: WaterSettings) => { s.quality!.source = 'hydrology.drainage'; },
    (s: WaterSettings) => { s.treatment = null; }
  ]) {
    const changed = structuredClone(settings); change(changed);
    assert.notEqual(waterComparisonKey(changed, calculated(changed)), key);
  }
});
test('comparison rejects changed surface and pollutant identities without guessing correspondence', () => {
  const settings = syntheticWaterSettings(), key = waterComparisonKey(settings, calculated(settings));
  const surfaces = structuredClone(settings); surfaces.hydrology!.surfaces[0].id = 'other';
  for (const p of surfaces.hydrology!.periods) p.surfaces[0].id = 'other';
  assert.notEqual(waterComparisonKey(surfaces, calculated(surfaces)), key);
  const pollutants = structuredClone(settings);
  for (const stage of [pollutants.quality, pollutants.treatment]) for (const p of stage!.periods) p.pollutants[0].id = 'TOC';
  assert.notEqual(waterComparisonKey(pollutants, calculated(pollutants)), key);
});
test('phase binding compares actual selected phase identities even when footprints are numerically equal', () => {
  const settings = syntheticWaterSettings(), manualKey = waterComparisonKey(settings, calculated(settings));
  const phases = [{ phase: 1, startYear: 2024, endYear: 2024, baseArea: 1000 }, { phase: 2, startYear: 2024, endYear: 2024, baseArea: 1000 }];
  for (const p of settings.hydrology!.periods) p.surfaces[0].area = { kind: 'landfill-phase', phase: 1 };
  const firstKey = waterComparisonKey(settings, calculated(settings, phases)); assert.notEqual(firstKey, manualKey);
  for (const p of settings.hydrology!.periods) p.surfaces[0].area = { kind: 'landfill-phase', phase: 2 };
  assert.notEqual(waterComparisonKey(settings, calculated(settings, phases)), firstKey);
});
