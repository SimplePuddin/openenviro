import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePopulationCsv, POPULATION_CSV_MAX_BYTES } from '../src/populationCsv.ts';
import { decodePopulationCsv, populationCsvDraft } from '../src/populationCsvDraft.ts';
const options = { delimiter: ',', numberFormat: 'plain' } as const;
const data = () => parsePopulationCsv('year,population\n2025,1123693\n2008,851292\n2015,950000', options);
test('CSV draft: chronological endpoints map to existing string fields', () => {
  assert.deepEqual(populationCsvDraft(data(), '2100'), {firstYear:'2008',firstPopulation:'851292',baseYear:'2025',basePopulation:'1123693',endYear:'2100'});
});
test('CSV draft: preserves a valid one-year horizon', () => assert.equal(populationCsvDraft(data(), '2026').endYear, '2026'));
test('CSV draft: preserves a valid hundred-year horizon', () => assert.equal(populationCsvDraft(data(), '2125').endYear, '2125'));
for (const end of ['', '2025', '2020', '2126', '2060.5', 'Infinity']) {
  test(`CSV draft: invalid end year ${JSON.stringify(end)} uses 35-year draft default`, () => assert.equal(populationCsvDraft(data(), end).endYear, '2060'));
}
test('CSV draft: mapping neither mutates nor aliases historical data', () => {
  const input=data(), before=JSON.stringify(input), fields=populationCsvDraft(input,'2100');
  fields.firstPopulation='1'; assert.equal(JSON.stringify(input),before); assert.equal(input.rows.length,3);
});
test('CSV decode: BOM and Unicode are preserved correctly', () => assert.equal(decodePopulationCsv(new TextEncoder().encode('\uFEFFyear,population\n2008,851292')), 'year,population\n2008,851292'));
test('CSV decode: rejects invalid UTF-8', () => assert.throws(() => decodePopulationCsv(Uint8Array.of(0xc3,0x28)), TypeError));
test('CSV decode: rejects oversized raw bytes', () => assert.throws(() => decodePopulationCsv(new Uint8Array(POPULATION_CSV_MAX_BYTES+1)), RangeError));
test('CSV draft: locale input uses canonical digits, not display formatting', () => {
 const result=parsePopulationCsv('year;population\n2008;851.292\n2025;1.123.693',{delimiter:';',numberFormat:'tr'});
 assert.equal(populationCsvDraft(result,'2100').basePopulation,'1123693');
});
