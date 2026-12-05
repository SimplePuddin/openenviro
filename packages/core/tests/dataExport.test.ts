import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sakaryaCityScenario } from '../src/cityScenario.ts';
import { evaluateComparisonScenario } from '../src/scenarioComparison.ts';
import { createEngineeringExport, encodeCsv, encodeEngineeringJson, exportFilename, validateExportTable, EXPORT_BASIS, type ExportTable } from '../src/dataExport.ts';
import { crc32, encodeXlsx } from '../src/xlsxExport.ts';
const ref=()=>createEngineeringExport(sakaryaCityScenario());
const table=(name:string, rows:ExportTable['rows']=[['test',12]])=>({name,headers:['Text','Number'],rows});
function entries(bytes:Uint8Array){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), dec=new TextDecoder(), result=new Map<string,string>();
  let p=0;
  while(view.getUint32(p,true)===0x04034b50){
    const size=view.getUint32(p+18,true),n=view.getUint16(p+26,true),extra=view.getUint16(p+28,true),start=p+30+n+extra;
    const name=dec.decode(bytes.subarray(p+30,p+30+n)),data=bytes.subarray(start,start+size);
    assert.equal(view.getUint32(p+14,true),crc32(data));result.set(name,dec.decode(data));p=start+size;
  }
  const e=bytes.length-22;assert.equal(view.getUint32(e,true),0x06054b50);assert.equal(view.getUint16(e+10,true),result.size);assert.equal(view.getUint32(e+16,true),p);assert.equal(view.getUint32(p,true),0x02014b50);
  return result;
}
test('Reference export includes six named worksheets',()=>assert.deepEqual(ref().tables.map(t=>t.name),['Summary','Inputs','Annual waste','Airspace','Gas energy climate','Notes and warnings']));
test('Export metrics exactly match the shared comparison engine',()=>assert.deepEqual(ref().metrics,evaluateComparisonScenario(sakaryaCityScenario()).metrics));
test('Export reproduces 30 operating and 80 gas years',()=>{const d=ref();assert.equal(d.tables[2].rows.length,30);assert.equal(d.tables[3].rows.length,30);assert.equal(d.tables[4].rows.length,80);assert.equal(d.tables[4].rows.at(-1)![3],2110)});
test('Annual waste and airspace endpoints agree with engine totals',()=>{const d=ref();assert.equal(d.tables[2].rows.at(-1)![21],d.metrics.totalLandfill);assert.equal(d.tables[3].rows.at(-1)![10],d.metrics.occupiedAirspace)});
test('Gas energy and climate are reconciled outputs',()=>{const d=ref();const rows=d.tables[4].rows;const sum=rows.reduce((s,r)=>s+Number(r[17]),0);assert.ok(Math.abs(sum-d.metrics.netElectricity!)<1e-7);assert.equal(rows.at(-1)![25],d.metrics.climateBenefit)});
test('Reference assumptions and record identity accompany every row',()=>{const s=sakaryaCityScenario(),d=createEngineeringExport(s,'My alternative');for(const t of d.tables)for(const row of t.rows)assert.deepEqual(row.slice(0,3),[s.id,'My alternative',EXPORT_BASIS]);assert.equal(d.referenceBasis.compactedDensity,.8)});
test('Source inputs are not mutated',()=>{const s=sakaryaCityScenario(),before=JSON.stringify(s);createEngineeringExport(s);assert.equal(JSON.stringify(s),before)});
test('Zero waste preserves zero quantities and undefined share',()=>{const s=sakaryaCityScenario();s.projection.baseWasteRate=0;const d=createEngineeringExport(s);assert.equal(d.metrics.totalLandfill,0);assert.equal(d.metrics.landfillShare,null);assert.equal(d.metrics.peakGas,0)});
test('Insufficient capacity is exported as a warning',()=>{const s=sakaryaCityScenario();s.projection.baseWasteRate=10;assert.ok(createEngineeringExport(s).warnings.some(w=>w.includes('insufficient')))});
test('Unavailable gas retains operating data and blank gas metrics',()=>{const s=sakaryaCityScenario();Object.assign(s.projection,{baseYear:9950,startYear:9951,endYear:9999});s.designYear=9999;const d=createEngineeringExport(s);assert.equal(d.gasAvailable,false);assert.equal(d.metrics.peakGas,null);assert.equal(d.tables[4].rows.length,0);assert.equal(d.tables[2].rows.length,49)});
test('Results JSON is versioned and separate from scenario import',()=>{const d=ref(),p=JSON.parse(encodeEngineeringJson(d));assert.equal(p.kind,'openenviro-engineering-results');assert.equal(p.schemaVersion,1);assert.deepEqual(p.scenario,d.scenario);assert.deepEqual(p.tables,d.tables)});
test('CSV uses UTF8 BOM, CRLF, comma separator and decimal point',()=>assert.equal(encodeCsv(table('CSV',[['Türkiye',12.5]])),'\ufeff"Text","Number"\r\n"Türkiye",12.5\r\n'));
test('CSV escapes commas, double quotes and embedded newlines',()=>assert.equal(encodeCsv(table('CSV',[['a,"b"\nc',1]])),'\ufeff"Text","Number"\r\n"a,""b""\nc",1\r\n'));
test('CSV protects formula-looking strings but preserves negative numbers',()=>{const csv=encodeCsv(table('CSV',[['=SUM(1,2)',-5],[' +1',-2],['\t@cmd',3],['-hello',4]]));for(const prefix of ["'=SUM","' +1","'\t@cmd","'-hello"])assert.ok(csv.includes(prefix));assert.ok(csv.includes(',-5\r\n'))});
test('CSV represents null as blank, not zero',()=>assert.ok(encodeCsv(table('CSV',[[null,0]])).endsWith(',0\r\n')));
test('Nonfinite values and ragged rows are rejected',()=>{assert.throws(()=>validateExportTable(table('Bad',[[NaN,0]])));assert.throws(()=>encodeCsv(table('Bad',[[1]])));assert.throws(()=>encodeXlsx([table('Bad',[[Infinity,0]])]))});
test('Excel length limit is enforced',()=>assert.throws(()=>encodeXlsx([table('Bad',[['x'.repeat(32768),0]])])));
test('Filename is portable and avoids path components',()=>{assert.equal(exportFilename('../Sakarya: 2060','results.xlsx'),'openenviro-Sakarya-2060-reference-results.xlsx');assert.ok(exportFilename('東京','results.xlsx').includes('city-scenario'))});
test('CRC32 standard check vector',()=>assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926));
test('Workbook has all six sheets, XML parts and valid ZIP checksums',()=>{const z=entries(encodeXlsx(ref().tables));assert.equal(z.size,11);assert.ok(z.get('xl/workbook.xml')!.includes('Gas energy climate'));assert.ok(z.get('[Content_Types].xml')!.includes('spreadsheetml.sheet.main+xml'));assert.ok(z.has('xl/worksheets/sheet6.xml'))});
test('Excel user text is literal inline string, never a formula',()=>{const z=entries(encodeXlsx([table('Safe',[['=HYPERLINK("bad")',12.5]])]));const s=z.get('xl/worksheets/sheet1.xml')!;assert.ok(s.includes('t="inlineStr"'));assert.ok(s.includes('=HYPERLINK'));assert.ok(!s.includes('<f>'));assert.ok(s.includes('<c r="B2"><v>12.5</v></c>'))});
test('XML entities, Unicode and preserved whitespace are encoded',()=>{const s=entries(encodeXlsx([table('A & B',[[' <Türkiye> & "😀" ',1]])])).get('xl/worksheets/sheet1.xml')!;assert.ok(s.includes(' &lt;Türkiye&gt; &amp; &quot;😀&quot; '));assert.ok(s.includes('xml:space="preserve"'))});
test('Excel escape-looking text is escaped as literal',()=>assert.ok(entries(encodeXlsx([table('Safe',[['_x0041_',1]])])).get('xl/worksheets/sheet1.xml')!.includes('_x005F_x0041_')));
test('Illegal XML code points rejected, not silently changed',()=>assert.throws(()=>encodeXlsx([table('Bad',[['a\u0001b',1]])])));
test('Workbook preserves boolean and blank cells',()=>{const s=entries(encodeXlsx([table('Safe',[[true,null]])])).get('xl/worksheets/sheet1.xml')!;assert.ok(s.includes('<c r="A2" t="b"><v>1</v></c>'));assert.ok(s.includes('<c r="B2"/>'))});
test('Worksheet validation rejects empty, duplicate and illegal names',()=>{assert.throws(()=>encodeXlsx([]));assert.throws(()=>encodeXlsx([table('Test'),table('test')]));assert.throws(()=>encodeXlsx([table('Bad/Name')]));assert.throws(()=>encodeXlsx([table('a'.repeat(32))]))});
test('Header-only sheet remains valid and filterable',()=>{const s=entries(encodeXlsx([table('Empty',[])])).get('xl/worksheets/sheet1.xml')!;assert.ok(s.includes('ref="A1:B1"'));assert.ok(s.includes('state="frozen"'));assert.ok(s.includes('<autoFilter'))});
test('Deterministic workbook bytes for identical input',()=>assert.deepEqual(encodeXlsx(ref().tables),encodeXlsx(ref().tables)));
