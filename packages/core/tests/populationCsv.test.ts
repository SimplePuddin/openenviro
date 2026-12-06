import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePopulationCsv, PopulationCsvError, POPULATION_CSV_MAX_BYTES,
  POPULATION_CSV_MAX_ROWS,
} from '../src/populationCsv.ts';
import type { PopulationCsvErrorCode, PopulationCsvOptions } from '../src/populationCsv.ts';
import { projectPopulation } from '../src/population.ts';

const plain: PopulationCsvOptions = { delimiter: ',', numberFormat: 'plain' };
const tr: PopulationCsvOptions = { delimiter: ';', numberFormat: 'tr' };
const en: PopulationCsvOptions = { delimiter: ',', numberFormat: 'en' };
const basic = 'year,population\n2008,851292\n2025,1123693';
function fails(text: string, code: PopulationCsvErrorCode, line: number | null, options = plain) {
  assert.throws(() => parsePopulationCsv(text, options), (err: unknown) =>
    err instanceof PopulationCsvError && err.code === code && err.line === line);
}

test('CSV: Sakarya endpoints reproduce existing population engine', () => {
  const { first, last } = parsePopulationCsv(basic, plain);
  const r = projectPopulation(first.year, first.population, last.year, last.population, 2060);
  assert.equal(Math.round(r.arithmetic), 1684519);
  assert.equal(Math.round(r.geometric), 1990115);
});
test('CSV: all historical observations retained and sorted', () => {
  const r = parsePopulationCsv('year,population\n2025,300\n2008,100\n2010,200', plain);
  assert.deepEqual(r.rows, [{ year: 2008, population: 100 }, { year: 2010, population: 200 }, { year: 2025, population: 300 }]);
  assert.deepEqual(r.first, r.rows[0]);
  assert.deepEqual(r.last, r.rows[2]);
});
test('CSV: UTF-8 BOM and CRLF', () => assert.equal(parsePopulationCsv('\uFEFF' + basic.replace(/\n/g, '\r\n') + '\r\n', plain).rows.length, 2));
test('CSV: CR-only lines', () => assert.equal(parsePopulationCsv(basic.replace(/\n/g, '\r'), plain).rows.length, 2));
test('CSV: blank lines and surrounding field whitespace', () => assert.equal(parsePopulationCsv('\n YEAR , Population \n 2008 , 851292 \n\n 2025 , 1123693 \n  ', plain).last.population, 1123693));
test('CSV: reordered header columns', () => assert.equal(parsePopulationCsv('population,year\n851292,2008\n1123693,2025', plain).first.year, 2008));
test('CSV: quoted English thousands with comma delimiter', () => assert.equal(parsePopulationCsv('"year","population"\n2008,"851,292"\n2025,"1,123,693"', en).last.population, 1123693));
test('CSV: Turkish semicolon and grouped integers', () => assert.equal(parsePopulationCsv('year;population\n2008;851.292\n2025;1.123.693', tr).last.population, 1123693));
test('CSV: German grouped integers', () => assert.equal(parsePopulationCsv('year;population\n2008;851.292\n2025;1.123.693', { ...tr, numberFormat: 'de' }).last.population, 1123693));
test('CSV: delimiter and grouping are independent', () => assert.equal(parsePopulationCsv('year;population\n2008;851,292\n2025;1,123,693', { delimiter: ';', numberFormat: 'en' }).last.population, 1123693));
test('CSV: plain integers accepted in every locale', () => { for (const numberFormat of ['plain','en','tr','de'] as const) assert.equal(parsePopulationCsv(basic, { delimiter: ',', numberFormat }).last.population, 1123693); });
test('CSV: zero population rejected', () => fails('year,population\n2008,0\n2025,100', 'population', 2));
test('CSV: unsafe integer rejected', () => fails('year,population\n2008,9007199254740992\n2025,100', 'population', 2));
test('CSV: largest safe integer accepted', () => assert.equal(parsePopulationCsv('year,population\n2008,9007199254740991\n2025,100', plain).first.population, Number.MAX_SAFE_INTEGER));
for (const invalid of ['-12', '+12', '12.5', '1e3', '0x10', 'NaN', 'Infinity', '=1+1', '@SUM(1)', '1 000', '']) {
  test(`CSV: invalid population ${JSON.stringify(invalid)} rejected`, () => fails(`year,population\n2008,${invalid}\n2025,100`, 'population', 2));
}
test('CSV: invalid English grouping rejected', () => fails('year,population\n2008,"12,34"\n2025,100', 'population', 2, en));
test('CSV: Turkish decimal comma rejected', () => fails('year;population\n2008;1.123,50\n2025;100', 'population', 2, tr));
test('CSV: English decimal point rejected', () => fails('year,population\n2008,100.00\n2025,100', 'population', 2, en));
test('CSV: plain format does not interpret grouping', () => fails('year,population\n2008,"1,000"\n2025,100', 'population', 2));
test('CSV: unquoted comma grouping creates extra columns', () => fails('year,population\n2008,1,000\n2025,100', 'columns', 2, en));
test('CSV: duplicate year reports its physical line', () => fails('year,population\n2008,10\n\n2025,20\n2008,30', 'duplicate-year', 5));
test('CSV: missing cell rejected', () => fails('year,population\n2008\n2025,100', 'columns', 2));
test('CSV: extra column rejected', () => fails('year,population\n2008,100,x\n2025,100', 'columns', 2));
test('CSV: wrong delimiter rejected', () => fails(basic, 'header', 1, tr));
test('CSV: invalid header rejected', () => fails('year,people\n2008,10\n2025,20', 'header', 1));
test('CSV: duplicate header rejected', () => fails('year,year\n2008,10\n2025,20', 'header', 1));
test('CSV: empty file rejected', () => fails('\uFEFF\n\n', 'header', null));
test('CSV: only one observation rejected', () => fails('year,population\n2008,100', 'minimum-rows', null));
test('CSV: invalid year rejected', () => fails('year,population\n10000,100\n2025,100', 'year', 2));
test('CSV: fractional year rejected', () => fails('year,population\n2008.5,100\n2025,100', 'year', 2));
test('CSV: grouped year rejected', () => fails('year;population\n2.008;100\n2025;100', 'year', 2, tr));
test('CSV: unclosed quote rejected', () => fails('year,population\n2008,"100\n2025,200', 'syntax', 2));
test('CSV: characters after closing quote rejected', () => fails('year,population\n2008,"100"x\n2025,100', 'syntax', 2));
test('CSV: quote in bare field rejected', () => fails('year,population\n2008,1"00\n2025,100', 'syntax', 2));
test('CSV: escaped quote decoded and rejected as nonnumeric', () => fails('year,population\n2008,"1""00"\n2025,100', 'population', 2));
test('CSV: embedded newline preserves physical error line', () => fails('year,population\n2008,"100\n200"\n2025,100', 'population', 2));
test('CSV: quoted empty row is not silently skipped', () => fails('year,population\n""\n2025,100\n2026,110', 'columns', 2));
test('CSV: UTF-8 byte size limit applies to non-ASCII', () => fails('é'.repeat(POPULATION_CSV_MAX_BYTES / 2 + 1), 'size', null));
test('CSV: record limit prevents excessive files', () => fails('year,population\n' + '2008,100\n'.repeat(POPULATION_CSV_MAX_ROWS + 1), 'row-limit', POPULATION_CSV_MAX_ROWS + 2));
test('CSV: invalid options rejected', () => fails(basic, 'options', null, { delimiter: '|' as ',', numberFormat: 'plain' }));
test('CSV: endpoints do not alias observations or later results', () => {
  const first = parsePopulationCsv(basic, plain);
  first.first.population = 1;
  assert.equal(first.rows[0]!.population, 851292);
  assert.equal(parsePopulationCsv(basic, plain).first.population, 851292);
});
