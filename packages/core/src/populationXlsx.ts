import { parsePopulationCsv, type PopulationCsvResult } from './populationCsv.ts';
import { openPopulationZip } from './populationXlsxZip.ts';
export { XLSX_MAX_BYTES } from './populationXlsxZip.ts';
const MAIN='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL='http://schemas.openxmlformats.org/package/2006/relationships';
const DOCREL='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CT='http://schemas.openxmlformats.org/package/2006/content-types';
const MAX_SHEETS=32, MAX_ROWS=10000;
const bad=(message:string):never=>{throw new Error('XLSX: '+message);};
function children(el:Element, ns:string, name:string){return Array.from(el.children).filter(e=>e.namespaceURI===ns&&e.localName===name);}
function one(el:Element,ns:string,name:string,optional=false):Element|undefined {const a=children(el,ns,name);if(a.length>1||(!optional&&a.length!==1))bad('Invalid '+name);return a[0];}
function xml(bytes:Uint8Array,ns:string,name:string):Element {
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(/<!\s*(DOCTYPE|ENTITY)/i.test(text))bad('DTD and entities are not supported');
  const doc=new DOMParser().parseFromString(text,'application/xml');
  const root=doc.documentElement;
  if(doc.doctype||doc.getElementsByTagNameNS('*','parsererror').length||root.namespaceURI!==ns||root.localName!==name)bad('Invalid or unsupported '+name+' XML');
  return root;
}
function integer(value:string|null,limit:number):number {if(value===null||!/^\d+$/.test(value))return bad('Invalid integer attribute');const n=Number(value);if(!Number.isSafeInteger(n)||n>limit)return bad('Integer attribute exceeds limit');return n;}
function resolveTarget(value:string|null,base:string):string {
  if(!value||!/^\/?[A-Za-z0-9_.\-/]+$/.test(value)||value.includes('//'))return bad('Unsupported relationship target');
  const parts=(value.startsWith('/')?value.slice(1):base+value).split('/');
  if(parts.some(p=>!p||p==='.'||p==='..'))return bad('Unsafe relationship target');
  return parts.join('/');
}
function relationships(root:Element,base:string){
  const map=new Map<string,{type:string;path:string}>();
  for(const item of children(root,REL,'Relationship')){
    const id=item.getAttribute('Id'), type=item.getAttribute('Type'), mode=item.getAttribute('TargetMode');
    if(!id||!type||map.has(id)|| (mode!==null&&mode!=='Internal'))return bad('Invalid or external relationship');
    map.set(id,{type,path:resolveTarget(item.getAttribute('Target'),base)});
  }
  return map;
}
function richText(el:Element){
  const simple=children(el,MAIN,'t'), runs=children(el,MAIN,'r');
  if(simple.length>1||(simple.length&&runs.length))return bad('Invalid shared or inline string');
  return simple.length ? simple[0]!.textContent??'' : runs.map(r=>one(r,MAIN,'t')!.textContent??'').join('');
}
/** Convert validated raw worksheet cells to the existing canonical population parser. */
export function populationFromXlsxRows(rows: readonly { row:number; cells:readonly [string|number|null,string|number|null] }[]):PopulationCsvResult {
  if(rows.length>MAX_ROWS+1)return bad('Too many observations');
  let previous=0; const lines:string[]=[];const rowMap:number[]=[];
  for(const item of rows){
    if(!Number.isInteger(item.row)||item.row<=previous||item.row>1048576)return bad('Invalid worksheet row order'); previous=item.row;
    if(item.cells.every(v=>v===null||v===''))continue;
    if(item.cells.some(v=>v===null||v===''))return bad(`Row ${item.row}: missing cell`);
    if(item.cells.some(v=>typeof v==='string'&&/[\r\n]/.test(v)))return bad(`Row ${item.row}: multiline cell text is not supported`);
    lines.push(item.cells.map(v=>{if(typeof v==='number'&&!Number.isSafeInteger(v))return bad(`Row ${item.row}: expected an integer`);return '"'+String(v).replace(/"/g,'""')+'"';}).join(','));rowMap.push(item.row);
  }
  try{return parsePopulationCsv(lines.join('\n'),{delimiter:',',numberFormat:'plain'});}
  catch(error){if(error instanceof Error && 'line' in error && typeof error.line==='number'){return bad(`Worksheet row ${rowMap[error.line-1]??error.line}: ${error.message}`);}throw error;}
}
export type PopulationXlsxSheet={id:string;name:string};
/** Local, bounded, transitional OOXML reader. Formulas never run; input cells must be literal integers. */
export async function openPopulationXlsx(bytes:Uint8Array){
  const zip=openPopulationZip(bytes);
  const content=xml(await zip.read('[Content_Types].xml'),CT,'Types');
  const workbookTypes=children(content,CT,'Override').filter(e=>e.getAttribute('PartName')==='/xl/workbook.xml');
  if(workbookTypes.length!==1||workbookTypes[0]!.getAttribute('ContentType')!=='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml')return bad('Only ordinary .xlsx workbooks are supported');
  if(Array.from(content.children).some(e=>/macroEnabled|vbaProject|externalLink/i.test(e.getAttribute('ContentType')??'')))return bad('Active content or external links not supported');
  const rootRels=relationships(xml(await zip.read('_rels/.rels'),REL,'Relationships'),'');
  if([...rootRels.values()].filter(r=>r.type===DOCREL+'/officeDocument'&&r.path==='xl/workbook.xml').length!==1)return bad('Invalid workbook relationship');
  const workbook=xml(await zip.read('xl/workbook.xml'),MAIN,'workbook');
  const rels=relationships(xml(await zip.read('xl/_rels/workbook.xml.rels'),REL,'Relationships'),'xl/');
  const shared=[...rels.values()].filter(r=>r.type===DOCREL+'/sharedStrings');
  const styles=[...rels.values()].filter(r=>r.type===DOCREL+'/styles');
  if(shared.length>1||styles.length>1)return bad('Duplicate shared strings or styles part');
  const strings=shared[0]?children(xml(await zip.read(shared[0].path),MAIN,'sst'),MAIN,'si').map(richText):[];
  if(strings.length>20002||strings.some(s=>s.length>4096))return bad('Shared string limit exceeded');
  // Conservative input-cell numeric format allowlist. Reject date/time, percent, currency and custom formats.
  const formats=styles[0]?children(one(xml(await zip.read(styles[0].path),MAIN,'styleSheet'),MAIN,'cellXfs')!,MAIN,'xf').map(e=>integer(e.getAttribute('numFmtId'),65535)):[0];
  if(!formats.length||formats.length>4096)return bad('Invalid style count');
  const sheetNodes=children(one(workbook,MAIN,'sheets')!,MAIN,'sheet');
  if(!sheetNodes.length||sheetNodes.length>MAX_SHEETS)return bad('Invalid worksheet count');
  const paths=new Map<string,string>(); const names=new Set<string>();const sheets:PopulationXlsxSheet[]=[];
  for(const el of sheetNodes){
    if(el.getAttribute('state')&&el.getAttribute('state')!=='visible')continue;
    const id=el.getAttributeNS(DOCREL,'id'), name=el.getAttribute('name');
    if(!id||!name||name.length>31||paths.has(id)||names.has(name.toLowerCase()))return bad('Invalid worksheet identity');
    const rel=rels.get(id); if(!rel||rel.type!==DOCREL+'/worksheet'||!rel.path.startsWith('xl/worksheets/')||!zip.has(rel.path))return bad('Invalid worksheet relationship');
    paths.set(id,rel.path);names.add(name.toLowerCase());sheets.push({id,name});
  }
  if(!sheets.length)return bad('No visible worksheets');
  async function readSheet(id:string):Promise<PopulationCsvResult>{
    const path=paths.get(id);if(!path)return bad('Unknown worksheet');
    const sheet=xml(await zip.read(path),MAIN,'worksheet');
    if(sheet.getElementsByTagNameNS(MAIN,'f').length||sheet.getElementsByTagNameNS(MAIN,'mergeCell').length)return bad('Formulas and merged cells are not supported');
    const data=one(sheet,MAIN,'sheetData')!;
    const output:Array<{row:number;cells:[string|number|null,string|number|null]}>=[];
    const rows=children(data,MAIN,'row');if(rows.length>MAX_ROWS+1)return bad('Too many worksheet rows');
    for(const row of rows){
      const n=integer(row.getAttribute('r'),1048576); const cells:[string|number|null,string|number|null]=[null,null];const seen=new Set<string>();
      for(const cell of children(row,MAIN,'c')){
        const ref=cell.getAttribute('r'), match=ref?.match(/^([A-Z]{1,3})([1-9][0-9]*)$/);
        if(!match||Number(match[2])!==n||seen.has(ref!))return bad(`Row ${n}: invalid or duplicate cell reference`);seen.add(ref!);
        const type=cell.getAttribute('t')??'n'; const v=one(cell,MAIN,'v',true);const inline=one(cell,MAIN,'is',true);
        if(!v&&!inline)continue; // formatting-only cells
        if(match[1]!=='A'&&match[1]!=='B')return bad(`Row ${n}: expected only columns A and B`);
        let value:string|number;
        if(type==='inlineStr'&&inline&&!v)value=richText(inline);
        else if(type==='s'&&v&&!inline){const index=integer(v.textContent,strings.length);if(index>=strings.length)return bad(`Row ${n}: invalid shared string`);value=strings[index]!;}
        else if(type==='n'&&v&&!inline){const style=integer(cell.getAttribute('s')??'0',formats.length);if(style>=formats.length||![0,1,2,3,4,37,38,39,40].includes(formats[style]!))return bad(`Row ${n}: unsupported numeric format (dates and custom formats are not accepted)`);const raw=v.textContent??'';if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw))return bad(`Row ${n}: invalid number`);value=Number(raw);if(!Number.isSafeInteger(value))return bad(`Row ${n}: expected integer`);}
        else return bad(`Row ${n}: unsupported cell type`);
        cells[match[1]==='A'?0:1]=value;
      }
      output.push({row:n,cells});
    }
    return populationFromXlsxRows(output);
  }
  return {sheets:sheets.map(s=>({...s})),readSheet};
}
