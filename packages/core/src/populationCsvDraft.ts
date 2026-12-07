import { POPULATION_CSV_MAX_BYTES, type PopulationCsvResult } from './populationCsv.ts';
import { projectPopulation } from './population.ts';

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
  const requested = Number.isSafeInteger(current) && current > last.year && current <= 9999 && current - last.year <= 100
    ? current : Math.min(last.year + 35,9999);
  // Select the longest valid future horizon no later than the requested/default year.
  // A decline cannot be projected past zero; neither may an overflow exceed the UI's safe-count limits.
  // If no future year fits, use the base year as an explicit non-applicable sentinel; the import UI disables copying.
  let end = last.year;
  for(let y=requested;y>last.year;y--) {
    try {
      const r=projectPopulation(first.year,first.population,last.year,last.population,y);
      if(Number.isSafeInteger(Math.round(r.arithmetic))&&Number.isSafeInteger(Math.round(r.geometric))){end=y;break;}
    } catch (err) {
      if(!(err instanceof RangeError))throw err;
    }
  }
  return {
    firstYear: String(first.year), firstPopulation: String(first.population),
    baseYear: String(last.year), basePopulation: String(last.population), endYear: String(end),
  };
}
