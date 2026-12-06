import { POPULATION_CSV_MAX_BYTES, type PopulationCsvResult } from './populationCsv.ts';

export type PopulationCsvDraftFields = {
  firstYear: string; firstPopulation: string; baseYear: string;
  basePopulation: string; endYear: string;
};

/** Decode UTF-8 strictly; do not replace malformed bytes with replacement characters. */
export function decodePopulationCsv(bytes: Uint8Array): string {
  if (bytes.byteLength > POPULATION_CSV_MAX_BYTES) throw new RangeError('CSV exceeds size limit.');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** Map only validated CSV endpoints to the existing editable Population Lab fields. */
export function populationCsvDraft(result: PopulationCsvResult, endYear: string): PopulationCsvDraftFields {
  const { first, last } = result;
  const current = Number(endYear);
  const end = Number.isSafeInteger(current) && current > last.year && current - last.year <= 100
    ? current : last.year + 35;
  return {
    firstYear: String(first.year), firstPopulation: String(first.population),
    baseYear: String(last.year), basePopulation: String(last.population), endYear: String(end),
  };
}
