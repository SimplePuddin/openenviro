/** Checked waste boundary v2. Historical equations and archives stay unchanged. */
import {dailyWaste} from './waste.ts';
import {projectLandfillSchedule,type LandfillProjectionInput} from './landfillWaste.ts';

export const CHECKED_WASTE_VERSION=2 as const;
export class WasteNumericRangeError extends RangeError {
  readonly code='NUMERIC_RANGE';
  readonly field:string;
  constructor(field:string){super(`Waste calculation outside supported numerical range: ${field}`);this.name='WasteNumericRangeError';this.field=field;}
}
function checked(value:number,positive:boolean,field:string):number {
  if(!Number.isFinite(value)||value<0||(positive&&value===0))throw new WasteNumericRangeError(field);
  return value===0?0:value;
}
/** Persons * kg/person/day / 1000, in the historical operation order.
 * Reject nonfinite and lost-positive outputs, rather than silently rescaling
 * extreme inputs. Ordinary representable outputs retain the historical bits. */
export function checkedDailyWaste(population:number,wasteRate:number):number {
  return checked(dailyWaste(population,wasteRate),population>0&&wasteRate>0,'dailyWaste');
}

type AnnualRow=ReturnType<typeof projectLandfillSchedule>['rows'][number];
/** Guard a freshly computed historical projection. Not an independent solver or
 * a verifier for imported claims. Fractions and bases come from the validated
 * projection; reject the loss of mathematically positive flow at zero. */
export function assertCheckedProjectionRows(input:LandfillProjectionInput,rows:readonly AnnualRow[]):void {
  if(rows.length!==input.endYear-input.startYear+1)throw new WasteNumericRangeError('schedule');
  for(const row of rows){
    const elapsed=row.year-input.baseYear;
    const p=input.basePopulation>0&&(elapsed===0||input.annualPopulationGrowth>-1);
    const w=input.baseWasteRate>0&&(elapsed===0||(input.annualWasteRateGrowth??0)>-1);
    const g=p&&w;
    const residual=g&&input.recyclingFraction<1;
    const feed=residual&&input.compostFractionOfResidual>0;
    const direct=residual&&input.compostFractionOfResidual<1;
    const reject=feed&&(input.compostRejectFraction??0)>0;
    const retained=feed&&(input.compostRejectFraction??0)<1;
    const landfill=direct||reject;
    const fields:readonly [keyof AnnualRow,boolean][]=[
      ['population',p],['wasteRate',w],['dailyGenerated',g],
      ['dailyRecycled',g&&input.recyclingFraction>0],['dailyResidual',residual],
      ['dailyCompostFeed',feed],['dailyDirectLandfill',direct],['dailyCompostReject',reject],
      ['dailyCompostRetained',retained],['dailyLandfill',landfill],
      ['annualGenerated',g],['annualRecycled',g&&input.recyclingFraction>0],
      ['annualCompostFeed',feed],['annualDirectLandfill',direct],['annualCompostReject',reject],
      ['annualCompostRetained',retained],['annualLandfill',landfill],
    ];
    for(const [field,positive] of fields)checked(row[field] as number,positive,`${row.year}.${field}`);
    if(g){if(row.effectiveLandfillFraction===null)throw new WasteNumericRangeError(`${row.year}.effectiveLandfillFraction`);checked(row.effectiveLandfillFraction,landfill,`${row.year}.effectiveLandfillFraction`);}
  }
}
/** Opt-in raw SDK boundary. Same units and ordinary result as V1, no schema migration. */
export function projectCheckedLandfillSchedule(input:LandfillProjectionInput):ReturnType<typeof projectLandfillSchedule>{
  const schedule=projectLandfillSchedule(input);
  assertCheckedProjectionRows(input,schedule.rows);
  return schedule;
}
