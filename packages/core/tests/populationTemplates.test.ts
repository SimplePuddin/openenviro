import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPopulationTemplate, POPULATION_EXAMPLE_IDS, POPULATION_TEMPLATE_FORMATS } from '../src/populationTemplates.ts';
import { parsePopulationCsv } from '../src/populationCsv.ts';
import { decodePopulationCsv, populationCsvDraft } from '../src/populationCsvDraft.ts';

const expected = {
  sakarya: [{year:2008,population:851292},{year:2025,population:1123693}],
  growth: [{year:2010,population:500000},{year:2015,population:550000},{year:2020,population:600000}],
  decline: [{year:2010,population:600000},{year:2015,population:550000},{year:2020,population:500000}],
};
for (const example of POPULATION_EXAMPLE_IDS) {
  for (const format of POPULATION_TEMPLATE_FORMATS) {
    test(`Template: ${example}/${format} round trips through strict UTF-8 and CSV import`, () => {
      const file = createPopulationTemplate(example, format);
      const parsed = parsePopulationCsv(decodePopulationCsv(new TextEncoder().encode(file.text)), file.options);
      assert.deepEqual(parsed.rows, expected[example]);
      assert.equal(file.filename, `population-${example}-${format}.csv`);
      assert.equal(file.provenance, example === 'sakarya' ? 'project-reference' : 'synthetic');
    });
  }
}
test('Template: UTF-8 BOM and CRLF with final newline', () => {
  const text = createPopulationTemplate('sakarya','plain').text;
  assert.equal(text, '\uFEFFyear,population\r\n2008,851292\r\n2025,1123693\r\n');
});
test('Template: English grouping is CSV-quoted', () => {
  const file = createPopulationTemplate('sakarya','en');
  assert.ok(file.text.includes('2025,"1,123,693"'));
  assert.deepEqual(file.options,{delimiter:',',numberFormat:'en'});
});
test('Template: Turkish grouping and semicolon', () => {
  const file = createPopulationTemplate('sakarya','tr');
  assert.ok(file.text.includes('2025;1.123.693'));
  assert.deepEqual(file.options,{delimiter:';',numberFormat:'tr'});
});
test('Template: German grouping and semicolon', () => {
  const file = createPopulationTemplate('sakarya','de');
  assert.ok(file.text.includes('2025;1.123.693'));
  assert.deepEqual(file.options,{delimiter:';',numberFormat:'de'});
});
test('Template: invalid example fails explicitly', () => {
  assert.throws(() => createPopulationTemplate('other' as never,'plain'), RangeError);
});
test('Template: invalid format fails explicitly', () => {
  assert.throws(() => createPopulationTemplate('growth','other' as never), RangeError);
});
test('Template: calls return independent format options', () => {
  const file = createPopulationTemplate('growth','en');
  file.options.delimiter = ';';
  assert.equal(createPopulationTemplate('growth','en').options.delimiter, ',');
});
test('Template: growth example produces expected draft endpoints', () => {
  const file = createPopulationTemplate('growth','tr');
  assert.deepEqual(populationCsvDraft(parsePopulationCsv(file.text,file.options),'2030'), {
    firstYear:'2010', firstPopulation:'500000', baseYear:'2020',basePopulation:'600000',endYear:'2030',
  });
});
test('Template: decline example retains declining populations', () => {
  const file = createPopulationTemplate('decline','plain');
  const parsed = parsePopulationCsv(file.text,file.options);
  assert.ok(parsed.first.population > parsed.last.population);
});
test('Template: public canonical CSV matches generator (allow Git newline conversion)', () => {
  const text = readFileSync(new URL('../../../apps/web/public/templates/population.csv', import.meta.url),'utf8');
  assert.equal(text.replace(/\r\n/g,'\n'), createPopulationTemplate('sakarya','plain').text.replace(/\r\n/g,'\n'));
});
