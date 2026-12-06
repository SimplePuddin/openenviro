/** Local, bounded CSV import for historical population observations. */
export const POPULATION_CSV_MAX_BYTES = 5 * 1024 * 1024;
export const POPULATION_CSV_MAX_ROWS = 10_000;

export type PopulationCsvOptions = {
  delimiter: ',' | ';';
  numberFormat: 'plain' | 'en' | 'tr' | 'de';
};
export type PopulationObservation = { year: number; population: number };
export type PopulationCsvResult = {
  rows: PopulationObservation[];
  first: PopulationObservation;
  last: PopulationObservation;
};
export type PopulationCsvErrorCode =
  | 'options' | 'size' | 'syntax' | 'header' | 'columns'
  | 'row-limit' | 'year' | 'population' | 'duplicate-year' | 'minimum-rows';

export class PopulationCsvError extends Error {
  readonly code: PopulationCsvErrorCode;
  readonly line: number | null;
  constructor(code: PopulationCsvErrorCode, line: number | null, message: string) {
    super(line === null ? message : `Line ${line}: ${message}`);
    this.name = 'PopulationCsvError';
    this.code = code;
    this.line = line;
  }
}

type CsvRecord = { line: number; cells: string[] };

function readRecords(text: string, delimiter: ',' | ';'): CsvRecord[] {
  const records: CsvRecord[] = [];
  let line = 1;
  let start = 1;
  let cells: string[] = [];
  let field = '';
  let state: 'start' | 'plain' | 'quoted' | 'closed' = 'start';
  let quotedRecord = false;

  function finishField() {
    cells.push(field);
    if (cells.length > 2) {
      throw new PopulationCsvError('columns', start, 'Expected exactly two columns.');
    }
    field = '';
    state = 'start';
  }
  function finishRecord() {
    finishField();
    if (quotedRecord || cells.length !== 1 || cells[0]!.trim() !== '') {
      records.push({ line: start, cells });
      if (records.length > POPULATION_CSV_MAX_ROWS + 1) {
        throw new PopulationCsvError('row-limit', start, 'Too many data rows.');
      }
    }
    cells = [];
    quotedRecord = false;
  }

  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const newline = c === '\r' || c === '\n';
    if (state === 'quoted') {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else state = 'closed';
      } else if (newline) {
        field += '\n';
        if (c === '\r' && text[i + 1] === '\n') i++;
        line++;
      } else field += c;
      continue;
    }
    if (newline) {
      finishRecord();
      if (c === '\r' && text[i + 1] === '\n') i++;
      line++;
      start = line;
      continue;
    }
    if (c === delimiter) { finishField(); continue; }
    if (state === 'closed') {
      throw new PopulationCsvError('syntax', line, 'Unexpected text after a closing quote.');
    }
    if (c === '"') {
      if (state !== 'start') {
        throw new PopulationCsvError('syntax', line, 'Unexpected quote in an unquoted field.');
      }
      state = 'quoted';
      quotedRecord = true;
    } else {
      state = 'plain';
      field += c;
    }
  }
  if (state === 'quoted') {
    throw new PopulationCsvError('syntax', start, 'Unclosed quoted field.');
  }
  finishRecord();
  return records;
}

function positiveInteger(value: string): number | null {
  if (!/^[0-9]+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function populationInteger(raw: string, format: PopulationCsvOptions['numberFormat']): number | null {
  const value = raw.trim();
  const plain = positiveInteger(value);
  if (plain !== null) return plain;
  if (format === 'en' && /^[1-9][0-9]{0,2}(,[0-9]{3})+$/.test(value)) {
    return positiveInteger(value.replace(/,/g, ''));
  }
  if ((format === 'tr' || format === 'de') && /^[1-9][0-9]{0,2}(\.[0-9]{3})+$/.test(value)) {
    return positiveInteger(value.replace(/\./g, ''));
  }
  return null;
}

/**
 * Parse the complete file or throw: no partial imports, coercion or state mutation.
 * Delimiter and grouping are explicit, never auto-detected. Header order may vary.
 * Output is chronologically sorted; all observations are retained.
 */
export function parsePopulationCsv(text: string, options: PopulationCsvOptions): PopulationCsvResult {
  if (!options || ![',', ';'].includes(options.delimiter) ||
      !['plain', 'en', 'tr', 'de'].includes(options.numberFormat)) {
    throw new PopulationCsvError('options', null, 'Invalid delimiter or number format.');
  }
  if (typeof text !== 'string') {
    throw new PopulationCsvError('syntax', null, 'Expected CSV text.');
  }
  if (text.length > POPULATION_CSV_MAX_BYTES ||
      new TextEncoder().encode(text).byteLength > POPULATION_CSV_MAX_BYTES) {
    throw new PopulationCsvError('size', null, 'CSV exceeds the 5 MiB limit.');
  }
  const records = readRecords(text.replace(/^\uFEFF/, ''), options.delimiter);
  const header = records[0];
  if (!header) throw new PopulationCsvError('header', null, 'Missing year,population header.');
  const names = header.cells.map(cell => cell.trim().toLowerCase());
  const yi = names.indexOf('year');
  const pi = names.indexOf('population');
  if (names.length !== 2 || yi === -1 || pi === -1) {
    throw new PopulationCsvError('header', header.line, 'Expected the year and population columns.');
  }
  const rows: PopulationObservation[] = [];
  const seen = new Set<number>();
  for (const record of records.slice(1)) {
    if (record.cells.length !== 2) {
      throw new PopulationCsvError('columns', record.line, 'Expected exactly two columns.');
    }
    const year = positiveInteger(record.cells[yi]!.trim());
    if (year === null || year > 9999) {
      throw new PopulationCsvError('year', record.line, 'Year must be an integer from 1 to 9999.');
    }
    const population = populationInteger(record.cells[pi]!, options.numberFormat);
    if (population === null) {
      throw new PopulationCsvError('population', record.line, 'Population must be a positive safe integer in the selected format.');
    }
    if (seen.has(year)) {
      throw new PopulationCsvError('duplicate-year', record.line, `Duplicate year ${year}.`);
    }
    seen.add(year);
    rows.push({ year, population });
  }
  if (rows.length < 2) {
    throw new PopulationCsvError('minimum-rows', null, 'At least two distinct observations are required.');
  }
  rows.sort((a, b) => a.year - b.year);
  return { rows, first: { ...rows[0]! }, last: { ...rows[rows.length - 1]! } };
}
