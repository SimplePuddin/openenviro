import type { PopulationCsvOptions, PopulationObservation } from './populationCsv.ts';

export const POPULATION_EXAMPLE_IDS = ['sakarya', 'growth', 'decline'] as const;
export type PopulationExampleId = typeof POPULATION_EXAMPLE_IDS[number];
export const POPULATION_TEMPLATE_FORMATS = ['plain', 'en', 'tr', 'de'] as const;
export type PopulationTemplateFormat = typeof POPULATION_TEMPLATE_FORMATS[number];

const EXAMPLES: Record<PopulationExampleId, readonly PopulationObservation[]> = {
  sakarya: [{year: 2008, population: 851292}, {year: 2025, population: 1123693}],
  growth: [{year: 2010, population: 500000}, {year: 2015, population: 550000}, {year: 2020, population: 600000}],
  decline: [{year: 2010, population: 600000}, {year: 2015, population: 550000}, {year: 2020, population: 500000}],
};

export type PopulationTemplate = {
  filename: string;
  text: string;
  options: PopulationCsvOptions;
  provenance: 'project-reference' | 'synthetic';
};

/** Fixed educational examples only. No user data or arbitrary spreadsheet expressions. */
export function createPopulationTemplate(example: PopulationExampleId, format: PopulationTemplateFormat): PopulationTemplate {
  if (!POPULATION_EXAMPLE_IDS.includes(example) || !POPULATION_TEMPLATE_FORMATS.includes(format)) {
    throw new RangeError('Unknown population example or format.');
  }
  const delimiter = format === 'tr' || format === 'de' ? ';' : ',';
  const separator = format === 'en' ? ',' : '.';
  const lines = EXAMPLES[example].map(({year,population}) => {
    const digits = String(population);
    const grouped = format === 'plain' ? digits : digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
    return `${year}${delimiter}${format === 'en' ? `"${grouped}"` : grouped}`;
  });
  return {
    filename: `population-${example}-${format}.csv`,
    text: '\uFEFF' + [`year${delimiter}population`, ...lines].join('\r\n') + '\r\n',
    options: {delimiter, numberFormat: format},
    provenance: example === 'sakarya' ? 'project-reference' : 'synthetic',
  };
}
