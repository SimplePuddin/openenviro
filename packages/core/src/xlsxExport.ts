/** Minimal offline XLSX writer: OOXML inline strings + uncompressed ZIP (STORE).
 * No formula cells, macros, external links, shared strings or runtime dependencies.
 * Scope is small engineering result tables, not a general spreadsheet editor.
 */
import { validateExportTable, type ExportCell, type ExportTable } from './dataExport.ts';
const enc = new TextEncoder();
const LIMIT = 32 * 1024 * 1024;
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function xml(value: string) {
  // Reject illegal XML 1.0 characters rather than silently corrupting user text.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(value)) throw new RangeError('Text contains an unsupported XML character');
  return value.replace(/_x[0-9a-f]{4}_/gi,m=>'_x005F_'+m.slice(1)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;').replace(/\r/g,'&#13;');
}
function column(index:number) {
  let n=index+1, result='';
  while(n>0){n--;result=String.fromCharCode(65+n%26)+result;n=Math.floor(n/26);}
  return result;
}
type FormulaMap = ReadonlyMap<string, ReadonlyMap<string, string>>;

// Only internally generated arithmetic, simple spreadsheet functions and local references.
// Never accept user-provided text as a formula.
function checkedFormula(formula: string) {
  if (typeof formula !== 'string' || formula.length < 1 || formula.length > 2048) throw new RangeError('Invalid trusted formula length');
  const rest = formula.replace(/(?:Inputs|Population|Waste|Airspace|Gas|Summary)!/g,'')
    .replace(/\$?[A-Z]{1,3}\$?[1-9][0-9]*/g,'')
    .replace(/(?:IFERROR|IF|AND|COUNT|INT|NA|EXP|SUM|MAX)(?=\()/g,'')
    .replace(/[0-9]+(?:\.[0-9]+)?/g,'');
  if (!/^[+\-*/^(),:<> =]*$/.test(rest)) throw new RangeError('Unsupported trusted formula syntax');
  return formula;
}

function cell(value:ExportCell, ref:string, header:boolean, formula?:string) {
  const style=header?' s="1"':'';
  if (formula !== undefined) {
    if (header || typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError('Formula requires a finite numeric cached result');
    // XML-escape operators such as < and >. Text cells use the original literal path.
    return `<c r="${ref}"${style}><f>${xml(checkedFormula(formula))}</f><v>${value}</v></c>`;
  }
  if(value===null)return `<c r="${ref}"${style}/>`;
  if(typeof value==='number')return `<c r="${ref}"${style}><v>${value}</v></c>`;
  if(typeof value==='boolean')return `<c r="${ref}" t="b"${style}><v>${value?1:0}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
}
function sheet(table: ExportTable, formulas?:ReadonlyMap<string,string>) {
  const last=column(table.headers.length-1), end=`${last}${table.rows.length+1}`;
  const range=`A1:${end}`;
  const cols=table.headers.map((h,i)=>`<col min="${i+1}" max="${i+1}" width="${Math.min(64,table.rows.reduce((w,r)=>Math.max(w,typeof r[i]==='string'?String(r[i]).length+2:16),Math.max(16,h.length+4)))}" customWidth="1"/>`).join('');
  const rows=[table.headers,...table.rows].map((r,i)=>`<row r="${i+1}"${i===0?' ht="24" customHeight="1"':''}>${r.map((v,j)=>cell(v,`${column(j)}${i+1}`,i===0,formulas?.get(`${column(j)}${i+1}`))).join('')}</row>`).join('');
  return `${XML}<worksheet xmlns="${NS}"><dimension ref="${range}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${rows}</sheetData><autoFilter ref="${range}"/></worksheet>`;
}
const styles = `${XML}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF234B38"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(data:Uint8Array) {let c=0xffffffff;for(const b of data)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function header(size:number){const bytes=new Uint8Array(size), view=new DataView(bytes.buffer);return {bytes,u16:(at:number,n:number)=>view.setUint16(at,n,true),u32:(at:number,n:number)=>view.setUint32(at,n,true)};}
function zip(parts:{name:string;body:string}[]) {
  const local:Uint8Array[]=[], central:Uint8Array[]=[];
  let offset=0, centralSize=0;
  for(const part of parts){
    const name=enc.encode(part.name), data=enc.encode(part.body), crc=crc32(data);
    if(offset+data.length+name.length+30>LIMIT)throw new RangeError('Workbook exceeds export size limit');
    const a=header(30);a.u32(0,0x04034b50);a.u16(4,20);a.u16(6,0x800);a.u16(12,33);a.u32(14,crc);a.u32(18,data.length);a.u32(22,data.length);a.u16(26,name.length);
    const b=header(46);b.u32(0,0x02014b50);b.u16(4,20);b.u16(6,20);b.u16(8,0x800);b.u16(14,33);b.u32(16,crc);b.u32(20,data.length);b.u32(24,data.length);b.u16(28,name.length);b.u32(42,offset);
    local.push(a.bytes,name,data);central.push(b.bytes,name);offset+=30+name.length+data.length;centralSize+=46+name.length;
  }
  const end=header(22);end.u32(0,0x06054b50);end.u16(8,parts.length);end.u16(10,parts.length);end.u32(12,centralSize);end.u32(16,offset);
  const result=new Uint8Array(offset+centralSize+22);let pos=0;
  for(const chunk of [...local,...central,end.bytes]){result.set(chunk,pos);pos+=chunk.length;}
  return result;
}
export function encodeXlsx(tables: readonly ExportTable[]) {
  return encodeWorkbook(tables);
}

/** Internal formula export boundary. Call only with application-generated formula maps. */
export function encodeTrustedFormulaXlsx(tables: readonly ExportTable[], formulas: FormulaMap) {
  for (const [name, map] of formulas) {
    const table = tables.find(t => t.name === name);
    if (!table) throw new RangeError('Formula references an unknown worksheet');
    const valid = new Set<string>();
    table.rows.forEach((row,i)=>row.forEach((value,j)=>{if(typeof value==='number'&&Number.isFinite(value))valid.add(`${column(j)}${i+2}`);}));
    for (const [ref, formula] of map) {
      if (!valid.has(ref)) throw new RangeError('Formula references a nonnumeric or nonexistent data cell');
      checkedFormula(formula);
    }
  }
  return encodeWorkbook(tables, formulas);
}

function encodeWorkbook(tables: readonly ExportTable[], formulas?: FormulaMap) {
  if(!tables.length||tables.length>32)throw new RangeError('Provide 1-32 worksheets');
  const names=new Set<string>();let cells=0;
  for(const t of tables){
    validateExportTable(t);
    if(!t.name.trim()||t.name.length>31||/[\[\]:*?\/\\]/.test(t.name)||/^'|'$/.test(t.name)||t.name.toLowerCase()==='history')throw new RangeError('Invalid worksheet name');
    const key=t.name.toLowerCase();if(names.has(key))throw new RangeError('Duplicate worksheet name');names.add(key);
    cells+=(t.rows.length+1)*t.headers.length;
    if(cells>200000)throw new RangeError('Workbook exceeds cell limit');
  }
  const type='application/vnd.openxmlformats-officedocument.spreadsheetml';
  const parts=[
    {name:'[Content_Types].xml',body:`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${tables.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${type}.worksheet+xml"/>`).join('')}</Types>`},
    {name:'_rels/.rels',body:`${XML}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
    {name:'xl/workbook.xml',body:`${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${tables.map((t,i)=>`<sheet name="${xml(t.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets>${formulas?'<calcPr calcId="0" calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/>':''}</workbook>`},
    {name:'xl/_rels/workbook.xml.rels',body:`${XML}<Relationships xmlns="${PKG}">${tables.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${REL}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${tables.length+1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`},
    {name:'xl/styles.xml',body:styles},
    ...tables.map((t,i)=>({name:`xl/worksheets/sheet${i+1}.xml`,body:sheet(t,formulas?.get(t.name))})),
  ];
  return zip(parts);
}
