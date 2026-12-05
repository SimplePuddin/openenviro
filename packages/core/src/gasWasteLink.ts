/** Transfer planned, deposited wet waste, never cover soil or airspace. */
import type { LandfillGasWasteYear } from './landfillGas.ts';
import type { calculateLandfillScenario } from './landfillScenario.ts';
export type GasWasteSource = 'manual' | 'landfill-builder';
export type GasWasteSnapshot = {
  waste: readonly LandfillGasWasteYear[];
  capacityAdequate: boolean;
};
export function gasWasteSnapshot(result: ReturnType<typeof calculateLandfillScenario> | null): GasWasteSnapshot | null {
  if (result === null) return null;
  return { waste: result.waste.rows.map(({year,annualLandfill})=>({year,annualLandfill})), capacityAdequate:result.capacity.capacityAdequate===true };
}
/** A linked schedule is authoritative; do not parse hidden manual fields or fall back silently. */
export function resolveGasWasteSchedule(source: GasWasteSource, manual: () => readonly LandfillGasWasteYear[], linked: GasWasteSnapshot | null): LandfillGasWasteYear[] {
  let rows: readonly LandfillGasWasteYear[];
  if(source==='manual') rows=manual();
  else if(source==='landfill-builder') {
    if(linked===null) throw new RangeError('Correct the Landfill Builder scenario first. No manual fallback is used.');
    rows=linked.waste;
  } else throw new RangeError('Unknown waste schedule source.');
  if(!rows.length||rows.length>200) throw new RangeError('Provide 1 to 200 annual waste rows.');
  let total=0;
  return rows.map(({year,annualLandfill},i)=>{
    if(!Number.isSafeInteger(year)||year<1||year>9999) throw new RangeError('Waste year must be an integer from 1 to 9999.');
    if(i>0&&year!==rows[i-1].year+1) throw new RangeError('Waste years must be consecutive and chronological.');
    if(!Number.isFinite(annualLandfill)||annualLandfill<0) throw new RangeError('Annual waste mass must be finite and non-negative.');
    total+=annualLandfill;
    if(!Number.isFinite(total)) throw new RangeError('Total waste mass must be finite.');
    return {year,annualLandfill};
  });
}
