/** M18.05: formula workbook on the applied/saved city comparison basis. */
import type { CityScenario } from './cityScenario.ts';
import type { ExportCell, ExportTable } from './dataExport.ts';
import { comparisonBasis, evaluateComparisonScenario, LANDGEM_REFERENCE_WARNING, GAS_POLICY_SCOPE_WARNING } from './scenarioComparison.ts';
import { encodeTrustedFormulaXlsx } from './xlsxExport.ts';

export function createFormulaWorkbook(input: CityScenario, label?: string) {
  const e = evaluateComparisonScenario(input), basis = comparisonBasis();
  const p = e.scenario.projection, gas = e.gas?.gas;
  const tables: ExportTable[] = [];
  const formulas = new Map<string, Map<string, string>>();
  function add(name: string, headers: string[], rows: ExportCell[][]) {
    tables.push({name, headers, rows});
    const map = new Map<string, string>(); formulas.set(name, map); return map;
  }
  const inputs: ExportCell[][] = [
    ['Reference population', p.basePopulation, 'persons', 'Editable'],
    ['Population growth', p.annualPopulationGrowth, 'fraction/year', 'Editable (>= -1)'],
    ['Reference waste rate', p.baseWasteRate, 'kg/person/day', 'Editable'],
    ['Waste rate growth', p.annualWasteRateGrowth, 'fraction/year', 'Editable (>= -1)'],
    ['Recycling', p.recyclingFraction, 'fraction of generated', 'Editable (0-1)'],
    ['Compost feed', p.compostFractionOfResidual, 'fraction of residual', 'Editable (0-1)'],
    ['Compost rejects', p.compostRejectFraction, 'fraction of incoming feed', 'Editable (0-1)'],
    ['Represented days', p.daysInYear, 'days/year', 'Editable (integer 1-366)'],
    ['Compacted density', basis.compactedDensity, 't/m3', 'Editable (>0)'],
    ['Cover ratio', basis.coverFraction, 'cover/waste volume', 'Editable (>=0)'],
    ['Reserve ratio', basis.reserveFraction, 'fraction of occupied volume', 'Editable (>=0)'],
    ['Gross capacity', e.geometry.grossVolume, 'm3', 'Editable (>0)'],
    ['Reference year', p.baseYear, 'year', 'Fixed: regenerate to change'],
    ['First operating year', p.startYear, 'year', 'Fixed: regenerate to change'],
    ['Last operating year', p.endYear, 'year', 'Fixed: regenerate to change'],
    ['Design year', e.scenario.designYear, 'year', 'Fixed: regenerate to change'],
    ['Waste/capacity inputs valid (1=yes)', 1, 'flag', 'Calculated'],
    ['Methane potential L0', gas?.methanePotential ?? null, 'm3 CH4/t wet', gas ? 'Editable (>=0)' : 'Unavailable'],
    ['Decay rate k', gas?.decayRate ?? null, '1/year', gas ? 'Editable (>=0)' : 'Unavailable'],
    ['Methane volume fraction', gas?.methaneFraction ?? null, 'fraction', gas ? 'Editable (>0, <=1)' : 'Unavailable'],
    ['Gas inputs valid (1=yes)', gas ? 1 : 0, 'flag', 'Calculated'],
    ['First-year generation factor', gas?.firstYearFactor ?? null, '1/year', 'Calculated'],
    ['Annual decay factor', gas?.annualDecayFactor ?? null, 'fraction', 'Calculated'],
  ];
  const im = add('Inputs', ['Parameter','Value','Unit','Rule'], inputs);
  const v = (r: number) => `Inputs!$B$${r}`;
  const valid = (expression: string, isGas = false) => `IF(${v(isGas ? 22 : 18)}=1,${expression},NA())`;
  // Numeric count prevents blank/text inputs being silently interpreted as zero.
  im.set('B18', `IFERROR(IF(AND(COUNT(B2:B17)=16,B2>=0,B3>=-1,B4>=0,B5>=-1,B6>=0,B6<=1,B7>=0,B7<=1,B8>=0,B8<=1,B9>=1,B9<=366,B9=INT(B9),B10>0,B11>=0,B12>=0,B13>0,B14=${p.baseYear},B15=${p.startYear},B16=${p.endYear},B17=${e.scenario.designYear}),1,0),0)`);
  if (gas) {
    im.set('B22','IFERROR(IF(AND(B18=1,COUNT(B19:B21)=3,B19>=0,B20>=0,B21>0,B21<=1),1,0),0)');
    im.set('B23',valid(`B20*(${Array.from({length:10},(_,i)=>`EXP(-B20*${(i+1)/10})`).join('+')})/10`,true));
    im.set('B24',valid('EXP(-B20)',true));
  }
  const rows=e.city.schedule.rows;
  const pop=add('Population',['Year','Population (persons)','Waste rate (kg/person/day)','Represented days'], rows.map(r=>[r.year,r.population,r.wasteRate,r.daysInYear]));
  function growth(base: number, rate: number, r: number) {
    // Excel 0^0 is not valid, while the canonical JS model retains its base at elapsed=0.
    return valid(`IF(${v(base)}=0,0,IF(A${r}=${v(14)},${v(base)},${v(base)}*(1+${v(rate)})^(A${r}-${v(14)})))`);
  }
  rows.forEach((_,i)=>{const r=i+2;pop.set(`B${r}`,growth(2,3,r));pop.set(`C${r}`,growth(4,5,r));pop.set(`D${r}`,valid(v(9)));});
  const waste=add('Waste',['Year','Generated t/day','Recycled t/day','Residual t/day','Compost feed t/day','Rejects t/day','Net compost pathway t/day','Direct landfill t/day','Final landfill t/day','Generated t/year','Recycled t/year','Compost feed t/year','Rejects t/year','Net compost pathway t/year','Direct landfill t/year','Final landfill t/year','Cumulative landfill t','Mass balance error t'], rows.map(r=>[r.year,r.dailyGenerated,r.dailyRecycled,r.dailyResidual,r.dailyCompostFeed,r.dailyCompostReject,r.dailyCompostRetained,r.dailyDirectLandfill,r.dailyLandfill,r.annualGenerated,r.annualRecycled,r.annualCompostFeed,r.annualCompostReject,r.annualCompostRetained,r.annualDirectLandfill,r.annualLandfill,r.cumulativeLandfill,r.annualMassBalanceError]));
  rows.forEach((_,i)=>{const r=i+2;const f: Record<string,string>={B:`Population!B${r}*Population!C${r}/1000`,C:`B${r}*${v(6)}`,D:`B${r}-C${r}`,E:`D${r}*${v(7)}`,F:`E${r}*${v(8)}`,G:`E${r}-F${r}`,H:`D${r}-E${r}`,I:`H${r}+F${r}`,Q:i===0?`P${r}`:`Q${r-1}+P${r}`,R:`J${r}-K${r}-N${r}-P${r}`};
    ['B','C','E','F','G','H','I'].forEach((c,j)=>f[String.fromCharCode(74+j)]=`${c}${r}*Population!D${r}`);
    Object.entries(f).forEach(([c,expr])=>waste.set(`${c}${r}`,valid(expr)));
  });
  const air=add('Airspace',['Year','Planned waste t/year','Waste m3','Cover m3','Occupied m3','Cumulative waste m3','Cumulative cover m3','Cumulative occupied m3','Target with reserve m3','Capacity margin m3','Reserve margin m3'],e.capacity.rows.map(r=>[r.year,r.annualLandfill,r.wasteVolume,r.coverVolume,r.occupiedVolume,r.cumulativeWasteVolume,r.cumulativeCoverVolume,r.cumulativeOccupiedVolume,r.cumulativeOccupiedVolume+r.cumulativeOccupiedVolume*basis.reserveFraction,e.geometry.grossVolume-r.cumulativeOccupiedVolume,e.geometry.grossVolume-(r.cumulativeOccupiedVolume+r.cumulativeOccupiedVolume*basis.reserveFraction)]));
  rows.forEach((_,i)=>{const r=i+2;const f={B:`Waste!P${r}`,C:`B${r}/${v(10)}`,D:`C${r}*${v(11)}`,E:`C${r}+D${r}`,F:i===0?`C${r}`:`F${r-1}+C${r}`,G:i===0?`D${r}`:`G${r-1}+D${r}`,H:`F${r}+G${r}`,I:`H${r}+H${r}*${v(12)}`,J:`${v(13)}-H${r}`,K:`${v(13)}-I${r}`};Object.entries(f).forEach(([c,expr])=>air.set(`${c}${r}`,valid(expr)));});
  if (gas) {
    const gm=add('Gas',['Year','Planned accepted t/year','Generated methane m3/year','Generated CO2 m3/year','Total gas m3/year','Cumulative generated methane m3','Generated methane m3/hour'],gas.rows.map(r=>[r.year,r.acceptedMass,r.methaneVolume,r.carbonDioxideVolume,r.totalGasVolume,r.cumulativeMethaneVolume,r.methaneVolumePerHour]));
    gas.rows.forEach((_,i)=>{const r=i+2;const f={B:i<rows.length?`Waste!P${r}`:'0',C:i===0?'0':`C${r-1}*${v(24)}+B${r-1}*${v(19)}*${v(23)}`,D:`E${r}-C${r}`,E:`C${r}/${v(21)}`,F:i===0?`C${r}`:`F${r-1}+C${r}`,G:`C${r}/8760`};Object.entries(f).forEach(([c,expr])=>gm.set(`${c}${r}`,valid(expr,true)));});
  }
  const d=e.scenario.designYear-p.startYear+2, last=rows.length+1;
  const summary: ExportCell[][]=[];
  const sm=add('Summary',['Indicator','Value','Unit'],summary);
  function metric(name:string, value:number, unit:string, expression:string, isGas=false){summary.push([name,value,unit]);sm.set(`B${summary.length+1}`,valid(expression,isGas));}
  metric('Design population',e.city.design.population,'persons',`Population!B${d}`);
  metric('Generated waste',e.city.design.dailyGenerated,'t/day',`Waste!B${d}`);
  metric('Recycling',e.city.design.dailyRecycled,'t/day',`Waste!C${d}`);
  metric('Compost feed',e.city.design.dailyCompostFeed,'t/day',`Waste!E${d}`);
  metric('Final landfill',e.city.design.dailyLandfill,'t/day',`Waste!I${d}`);
  metric('Operating waste',e.city.schedule.totals.generated,'t',`SUM(Waste!J2:J${last})`);
  metric('Operating landfill',e.city.schedule.totals.landfill,'t',`Waste!Q${last}`);
  metric('Operating compost rejects',e.city.schedule.totals.compostReject,'t',`SUM(Waste!M2:M${last})`);
  metric('Occupied airspace',e.capacity.occupiedVolume,'m3',`Airspace!H${last}`);
  metric('Target airspace',e.capacity.targetAirspace,'m3',`Airspace!I${last}`);
  metric('Capacity margin',e.geometry.grossVolume-e.capacity.occupiedVolume,'m3',`Airspace!J${last}`);
  metric('Reserve margin',e.geometry.grossVolume-e.capacity.targetAirspace,'m3',`Airspace!K${last}`);
  if(gas){const end=gas.rows.length+1;metric('Peak total generated gas',gas.peak?.totalGasVolume??0,'m3/year',`MAX(Gas!E2:E${end})`,true);metric('Cumulative generated methane',gas.cumulativeMethaneVolume,'m3',`Gas!F${end}`,true);}
  add('Sources',['Topic','Details'],[
    ['Scenario',label?.trim() || e.scenario.name],['Scenario ID',e.scenario.id],['City',e.scenario.city.name],['Country',e.scenario.city.country],['Provenance',e.scenario.provenance.note],
    ['Version','OpenEnviro formula workbook v1; shared city comparison basis'],['Edit','Edit numeric Value cells marked Editable on Inputs. All year rows and fixed years are fixed; export again for a different time horizon. Do not edit formulas.'],
    ['Validation','A 0 validity flag means invalid inputs; dependent formulas return #N/A. Spreadsheet numeric precision and overflow differ from JavaScript.'],
    ['Scope','Population, annual waste, airspace and generated gas only. Fleet, compost facility sizing, gas recovery, energy and climate are not included in this formula workbook. Use the unchanged results snapshot for available reference outputs.'],
    ['Gas',gas?'LandGEM-style 10 age increments, 0.1-1 year, first contribution next year; planned intake even if capacity is insufficient. L0 and methane fraction are resolved at export and editable.':'Gas unavailable at export; no Gas sheet. Regenerate from a valid scenario.'],
    ['Scientific reference',LANDGEM_REFERENCE_WARNING],['Gas policy scope',GAS_POLICY_SCOPE_WARNING],
    ['Waste','Net compost pathway is incoming feed less rejects, not final compost product.'],['Landfill','Cover ratio is relative to waste volume. Reserve is a design allowance, not occupied space.'],['Source','US EPA LandGEM 3.02 User Guide EPA-600/R-05/047 (2005), section 1.2; OpenEnviro landfillWaste, landfillCapacity, landfillGas and scenarioComparison models.'],
    ['Disclaimer','Educational screening only; not professional engineering approval. Cached values are calculated by OpenEnviro at export. Excel must recalculate after edits.'],
  ]);
  // Display summary first without changing any A1 references.
  tables.sort((a,b)=>a.name==='Summary'?-1:b.name==='Summary'?1:0);
  return {tables,formulas};
}

export function encodeFormulaWorkbook(input: CityScenario,label?:string){
  const {tables,formulas}=createFormulaWorkbook(input,label);
  return encodeTrustedFormulaXlsx(tables,formulas);
}
