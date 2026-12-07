/** Exercise the real lazy XLSX production module in Chromium, not a DOM mock. */
import assert from 'node:assert/strict'
import {deflateRawSync} from 'node:zlib'
const M='http://schemas.openxmlformats.org/spreadsheetml/2006/main',R='http://schemas.openxmlformats.org/package/2006/relationships',D='http://schemas.openxmlformats.org/officeDocument/2006/relationships',C='http://schemas.openxmlformats.org/package/2006/content-types'
const type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'
const crc=b=>{let n=0xffffffff;for(const v of b){n^=v;for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1}return (n^0xffffffff)>>>0}
export function archive(parts,compress=false){
 const local=[],central=[];let offset=0
 for(const [path,text] of Object.entries(parts)){
  const name=Buffer.from(path),raw=Buffer.from(text),packed=compress?deflateRawSync(raw):raw,method=compress?8:0
  const a=Buffer.alloc(30),b=Buffer.alloc(46),check=crc(raw)
  a.writeUInt32LE(0x04034b50);a.writeUInt16LE(20,4);a.writeUInt16LE(method,8);a.writeUInt32LE(check,14);a.writeUInt32LE(packed.length,18);a.writeUInt32LE(raw.length,22);a.writeUInt16LE(name.length,26)
  b.writeUInt32LE(0x02014b50);b.writeUInt16LE(20,4);b.writeUInt16LE(20,6);b.writeUInt16LE(method,10);b.writeUInt32LE(check,16);b.writeUInt32LE(packed.length,20);b.writeUInt32LE(raw.length,24);b.writeUInt16LE(name.length,28);b.writeUInt32LE(offset,42)
  local.push(a,name,packed);central.push(b,name);offset+=a.length+name.length+packed.length
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(parts).length,8);end.writeUInt16LE(Object.keys(parts).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16)
 return Buffer.concat([...local,directory,end])
}
const sheetPath='xl/worksheets/sheet1.xml',workbookPath='xl/workbook.xml',relsPath='xl/_rels/workbook.xml.rels',rootPath='_rels/.rels',ctPath='[Content_Types].xml'
const cell=(ref,value,attrs='')=>`<c r="${ref}"${attrs}><v>${value}</v></c>`
const str=(ref,value)=>`<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`
const row=(n,contents)=>`<row r="${n}">${contents}</row>`
const hdr=row(1,str('A1','year')+str('B1','population'))
const a=row(2,cell('A2','2008')+cell('B2','851292'))
const b=row(3,cell('A3','2025')+cell('B3','1123693'))
const worksheet=rows=>`<worksheet xmlns="${M}"><sheetData>${rows}</sheetData></worksheet>`
const rel=(id,kind,target,mode='')=>`<Relationship Id="${id}" Type="${D}/${kind}" Target="${target}"${mode}/>`
const rels=body=>`<Relationships xmlns="${R}">${body}</Relationships>`
const wb=sheets=>`<workbook xmlns="${M}" xmlns:r="${D}"><sheets>${sheets}</sheets></workbook>`
const sh=(id='rId1',name='Population',attrs='')=>`<sheet name="${name}" sheetId="1" r:id="${id}"${attrs}/>`
const override=(part,kind)=>`<Override PartName="${part}" ContentType="${kind}"/>`
export const validParts=()=>({[ctPath]:`<Types xmlns="${C}">${override('/xl/workbook.xml',type)}</Types>`,[rootPath]:rels(rel('rId1','officeDocument','xl/workbook.xml')),[workbookPath]:wb(sh()),[relsPath]:rels(rel('rId1','worksheet','worksheets/sheet1.xml')),[sheetPath]:worksheet(hdr+a+b)})
const expected=[{year:2008,population:851292},{year:2025,population:1123693}]
const modify=(path,fn)=>p=>{p[path]=fn(p[path]);return p}
const rows=s=>modify(sheetPath,()=>worksheet(s))
const shared=p=>({...p,[relsPath]:rels(rel('rId1','worksheet','worksheets/sheet1.xml')+rel('rId2','sharedStrings','sharedStrings.xml')),'xl/sharedStrings.xml':`<sst xmlns="${M}"><si><r><t>ye</t></r><r><t>ar</t></r></si><si><t>population</t></si></sst>`,[sheetPath]:worksheet(row(1,cell('A1','0',' t="s"')+cell('B1','1',' t="s"'))+a+b)})
const styled=(format)=>p=>({...p,[relsPath]:rels(rel('rId1','worksheet','worksheets/sheet1.xml')+rel('rId2','styles','styles.xml')),'xl/styles.xml':`<styleSheet xmlns="${M}"><cellXfs><xf numFmtId="0"/><xf numFmtId="${format}"/></cellXfs></styleSheet>`,[sheetPath]:worksheet(hdr+row(2,cell('A2','2008',' s="1"')+cell('B2','851292'))+b)})
export function xlsxCases(){
 const ok=(name,change=p=>p,compress=false)=>({name,bytes:archive(change(validParts()),compress),expected})
 const no=(name,change,error)=>({name,bytes:archive(change(validParts())),error})
 return [ok('stored literal workbook'),ok('deflated workbook',p=>p,true),ok('shared strings with rich text',shared),ok('supported integer format',styled(3)),ok('sparse physical rows',rows(hdr+a+row(7,cell('A7','2025')+cell('B7','1123693')))),ok('scientific notation integral value',rows(hdr+row(2,cell('A2','2.008e3')+cell('B2','851292'))+b)),ok('hidden sheet skipped',modify(workbookPath,()=>wb(sh('hidden','Hidden',' state="hidden"')+sh()))),
 no('external relationship',modify(relsPath,()=>rels(rel('rId1','worksheet','https://invalid.example/sheet.xml',' TargetMode="External"'))),/external relationship/i),
 no('path traversal',modify(relsPath,()=>rels(rel('rId1','worksheet','../worksheets/sheet1.xml'))),/Unsafe relationship target/),
 no('duplicate relationship id',modify(relsPath,()=>rels(rel('rId1','worksheet','worksheets/sheet1.xml')+rel('rId1','worksheet','worksheets/sheet1.xml'))),/Invalid or external relationship/),
 no('macro content',modify(ctPath,s=>s.replace('</Types>',override('/xl/vbaProject.bin','application/vnd.ms-office.vbaProject')+'</Types>')),/Active content/),
 no('wrong workbook type',modify(ctPath,s=>s.replace(type,'application/vnd.ms-excel.sheet.macroEnabled.main+xml')),/ordinary .xlsx/),
 no('missing workbook relationship',modify(rootPath,()=>rels('')),/Invalid workbook relationship/),
 no('DOCTYPE',modify(sheetPath,s=>'<!DOCTYPE worksheet>'+s),/DTD and entities/),
 no('malformed XML',modify(sheetPath,s=>s.replace('</worksheet>','')),/Invalid or unsupported worksheet XML/),
 no('wrong worksheet namespace',modify(sheetPath,s=>s.replace(M,'urn:wrong')),/Invalid or unsupported worksheet XML/),
 no('formula cached result',modify(sheetPath,s=>s.replace('<v>851292</v>','<f>1+1</f><v>851292</v>')),/Formulas and merged/),
 no('merged cells',modify(sheetPath,s=>s.replace('</worksheet>','<mergeCells><mergeCell ref="A1:B1"/></mergeCells></worksheet>')),/Formulas and merged/),
 no('date style',styled(14),/unsupported numeric format/),no('percent style',styled(9),/unsupported numeric format/),
 no('out of range shared string',p=>modify(sheetPath,s=>s.replace('<v>0</v>','<v>2</v>'))(shared(p)),/invalid shared string/),
 no('duplicate worksheet names',modify(workbookPath,()=>wb(sh()+sh('rId2','population'))),/Invalid worksheet identity/),
 no('all hidden',modify(workbookPath,()=>wb(sh('rId1','Hidden',' state="hidden"'))),/No visible worksheets/),
 no('extra populated column',rows(hdr+row(2,cell('A2','2008')+cell('B2','851292')+cell('C2','9'))+b),/only columns A and B/),
 no('duplicate cell reference',rows(hdr+row(2,cell('A2','2008')+cell('A2','2009')+cell('B2','851292'))+b),/invalid or duplicate cell reference/),
 no('mismatched row reference',rows(hdr+row(2,cell('A3','2008')+cell('B2','851292'))+b),/invalid or duplicate cell reference/),
 no('fractional literal',rows(hdr+row(2,cell('A2','2008')+cell('B2','851292.5'))+b),/expected integer/),
 no('boolean input',rows(hdr+row(2,cell('A2','2008')+cell('B2','1',' t="b"'))+b),/unsupported cell type/),
 no('missing data cell',rows(hdr+row(2,cell('A2','2008'))+b),/missing cell/),
 no('duplicate sheetData',modify(sheetPath,s=>s.replace('</worksheet>','<sheetData/></worksheet>')),/Invalid sheetData/),
 no('too many worksheet declarations',modify(workbookPath,()=>wb(Array.from({length:33},(_,i)=>sh('r'+i,'Sheet'+i)).join(''))),/Invalid worksheet count/),
 ]
}
export async function runXlsxCases({cdp,chunkURL,cases=xlsxCases()}){
 for(const c of cases){
  const result=await cdp.eval(`(async()=>{try{const m=await import(${JSON.stringify(chunkURL)});const bytes=Uint8Array.from(atob(${JSON.stringify(c.bytes.toString('base64'))}),c=>c.charCodeAt(0));const w=await m.openPopulationXlsx(bytes);return {sheets:w.sheets,rows:(await w.readSheet(w.sheets[0].id)).rows}}catch(e){return {error:String(e.message||e)}}})()`)
  if(c.error)assert.match(result.error??'',c.error,c.name+': '+JSON.stringify(result));else{assert.deepEqual(result.rows,c.expected,c.name+': '+JSON.stringify(result));assert.equal(result.sheets.length,1,c.name)}
 }
 return cases.length
}
export function productionXlsxChunk(shell){const paths=shell.entries.map(e=>e.path).filter(p=>/^assets\/populationXlsx-[A-Za-z0-9_-]+\.js$/.test(p));assert.equal(paths.length,1,'Expected one lazy XLSX chunk');return './'+paths[0]}
export async function verifyXlsxXml({cdp,shell,pass}){const n=await runXlsxCases({cdp,chunkURL:await cdp.eval(`new URL(${JSON.stringify(productionXlsxChunk(shell))},location.href).href`)});pass(`A07 actual lazy XLSX parser: ${n} positive and adversarial XML/ZIP fixtures`)}
export async function verifyXlsxOffline({cdp,shell,pass}){
 assert.equal(await cdp.eval('navigator.onLine'),false)
 const chunk=await cdp.eval(`new URL(${JSON.stringify(productionXlsxChunk(shell))},location.href).href`);await runXlsxCases({cdp,chunkURL:chunk,cases:xlsxCases().filter(c=>['deflated workbook','formula cached result'].includes(c.name))})
 pass('A07 real offline lazy XLSX import and formula rejection')
}
