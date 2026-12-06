import test from 'node:test';
import assert from 'node:assert/strict';
import { createPopulationTemplate, POPULATION_EXAMPLE_IDS, POPULATION_TEMPLATE_FORMATS } from '../src/populationTemplates.ts';
import { parsePopulationCsv } from '../src/populationCsv.ts';
import { populationCsvDraft } from '../src/populationCsvDraft.ts';
import { populationFromXlsxRows } from '../src/populationXlsx.ts';
import { openPopulationZip } from '../src/populationXlsxZip.ts';
import { sakaryaCityScenario } from '../src/cityScenario.ts';
import { createEngineeringExport, type ExportTable } from '../src/dataExport.ts';
import { createFormulaWorkbook, encodeFormulaWorkbook } from '../src/formulaWorkbook.ts';
import { encodeXlsx } from '../src/xlsxExport.ts';
import { encodeEngineeringReport } from '../src/engineeringReport.ts';
import { encodeEngineeringPrintReport } from '../src/engineeringReportPrint.ts';

for (const example of POPULATION_EXAMPLE_IDS) test(`Data Studio: ${example} CSV formats and XLSX rows yield identical draft`, () => {
  const standard=createPopulationTemplate(example,'plain');
  const parsed=parsePopulationCsv(standard.text,standard.options);
  const fromXlsx=populationFromXlsxRows([{row:1,cells:['year','population']},...parsed.rows.map((r,i)=>({row:i+2,cells:[r.year,r.population] as const}))]);
  assert.deepEqual(fromXlsx.rows,parsed.rows);
  for (const format of POPULATION_TEMPLATE_FORMATS) {
    const template=createPopulationTemplate(example,format);
    const result=parsePopulationCsv(template.text,template.options);
    assert.deepEqual(result.rows,fromXlsx.rows);
    assert.deepEqual(populationCsvDraft(result,'2060'),populationCsvDraft(fromXlsx,'2060'));
  }
});

const cases=['reference','rejects-and-growth','full-recycling'] as const;
function scenario(kind:typeof cases[number]) {
  const s=sakaryaCityScenario();
  if(kind==='rejects-and-growth') {s.projection.compostRejectFraction=.2;s.projection.annualWasteRateGrowth=.01;s.projection.daysInYear=366;}
  if(kind==='full-recycling') s.projection.recyclingFraction=1;
  return s;
}
function table(tables:readonly ExportTable[],name:string){const t=tables.find(t=>t.name===name);assert.ok(t,`missing ${name}`);return t;}
function column(t:ExportTable,name:string){const i=t.headers.indexOf(name);assert.ok(i>=0,`${t.name}: ${name}`);return i;}
function near(a:unknown,b:unknown){assert.equal(typeof a,'number');assert.equal(typeof b,'number');assert.ok(Number.isFinite(a)&&Number.isFinite(b));const x=a as number,y=b as number;assert.ok(Math.abs(x-y)<=1e-8*Math.max(1,Math.abs(y)),`${x} != ${y}`);}
const mappings=[
  ['Annual waste','Population',[['Year','Year'],['Population (persons)','Population (persons)'],['Waste rate (kg/person/day)','Waste rate (kg/person/day)'],['Represented days','Represented days']]],
  ['Annual waste','Waste',[['Year','Year'],['Generated (t/day)','Generated t/day'],['Recycled (t/day)','Recycled t/day'],['Compost feed (t/day)','Compost feed t/day'],['Final landfill (t/day)','Final landfill t/day'],['Mass balance error (t)','Mass balance error t']]],
  ['Airspace','Airspace',[['Year','Year'],['Planned landfill (t/year)','Planned waste t/year'],['Waste volume (m3/year)','Waste m3'],['Cover volume (m3/year)','Cover m3'],['Occupied volume (m3/year)','Occupied m3'],['Cumulative occupied (m3)','Cumulative occupied m3']]],
  ['Gas energy climate','Gas',[['Year','Year'],['Accepted planned mass (t/year)','Planned accepted t/year'],['Generated methane (m3/year)','Generated methane m3/year'],['Generated CO2 (m3/year)','Generated CO2 m3/year'],['Total gas (m3/year)','Total gas m3/year']]],
] as const;
function colRef(i:number){let s='';for(let n=i+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
async function numericCells(bytes:Uint8Array,idx:number){const zip=openPopulationZip(bytes);const xml=new TextDecoder().decode(await zip.read(`xl/worksheets/sheet${idx+1}.xml`));const values=new Map<string,number>();for(const m of xml.matchAll(/<c\b[^>]*\br="([A-Z]+\d+)"[^>]*>(?:<f>[^<]*<\/f>)?<v>([^<]+)<\/v><\/c>/g))values.set(m[1],Number(m[2]));return {values,xml};}
function matchRows(a:ExportTable,b:ExportTable,pairs:readonly (readonly [string,string])[],compare:(i:number,j:number,r:number)=>void){assert.equal(a.rows.length,b.rows.length,`${a.name}/${b.name} horizon`);for(const [x,y] of pairs){const i=column(a,x),j=column(b,y);for(let r=0;r<a.rows.length;r++)compare(i,j,r);}}
for (const kind of cases) {
  test(`Data Studio: ${kind} shared reference values agree in static and formula tables`,()=>{
    const s=scenario(kind),before=JSON.stringify(s),d=createEngineeringExport(s),b=createFormulaWorkbook(s);
    for(const [aName,bName,pairs] of mappings){if(aName==='Gas energy climate'&&!d.gasAvailable){assert.ok(!b.tables.some(t=>t.name==='Gas'));continue;}const a=table(d.tables,aName),c=table(b.tables,bName);matchRows(a,c,pairs,(i,j,r)=>near(a.rows[r][i],c.rows[r][j]));}
    assert.equal(JSON.stringify(s),before);
  });
  test(`Data Studio: ${kind} emitted XLSX cells agree with shared cached values`,async()=>{
    const s=scenario(kind),d=createEngineeringExport(s),b=createFormulaWorkbook(s),staticBytes=encodeXlsx(d.tables),formulaBytes=encodeFormulaWorkbook(s);
    const staticZip=openPopulationZip(staticBytes),formulaZip=openPopulationZip(formulaBytes);
    assert.doesNotMatch(new TextDecoder().decode(await staticZip.read('xl/workbook.xml')),/<calcPr/);
    assert.match(new TextDecoder().decode(await formulaZip.read('xl/workbook.xml')), /fullCalcOnLoad="1"/);
    for(const [aName,bName,pairs] of mappings){if(aName==='Gas energy climate'&&!d.gasAvailable)continue;const a=table(d.tables,aName),c=table(b.tables,bName);const x=await numericCells(staticBytes,d.tables.indexOf(a)),y=await numericCells(formulaBytes,b.tables.indexOf(c));assert.doesNotMatch(x.xml,/<f>/);assert.match(y.xml,/<f>/);matchRows(a,c,pairs,(i,j,r)=>{const aRef=`${colRef(i)}${r+2}`,bRef=`${colRef(j)}${r+2}`;near(x.values.get(aRef),a.rows[r][i]);near(y.values.get(bRef),c.rows[r][j]);near(x.values.get(aRef),y.values.get(bRef));});}
  });
  test(`Data Studio: ${kind} report and print share the same data in three languages`,()=>{
    const s=scenario(kind),d=createEngineeringExport(s),before=JSON.stringify(d);
    for(const language of ['en','tr','de'] as const)for(const detail of ['summary','full'] as const){const o={language,detail};const html=encodeEngineeringReport(d,o),print=encodeEngineeringPrintReport(d,o);assert.equal(html.split('</head>')[1],print.split('</head>')[1]);assert.ok(html.includes(`<html lang="${language}">`));assert.doesNotMatch(print,/<script|<iframe/);}
    assert.equal(JSON.stringify(d),before);
  });
}
