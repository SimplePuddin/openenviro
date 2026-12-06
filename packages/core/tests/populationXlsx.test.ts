import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { openPopulationZip, XLSX_MAX_BYTES } from '../src/populationXlsxZip.ts';
import { populationFromXlsxRows } from '../src/populationXlsx.ts';

function crc(b:Uint8Array){let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);}return (c^0xffffffff)>>>0;}
function archive(items:{name:string;data:string;deflate?:boolean;size?:number;flags?:number;descriptor?:boolean}[]){
  const locals:Buffer[]=[];const centrals:Buffer[]=[];let offset=0;
  for(const e of items){const name=Buffer.from(e.name), raw=Buffer.from(e.data), packed=e.deflate?deflateRawSync(raw):raw;const method=e.deflate?8:0, size=e.size??raw.length, flags=(e.flags??0)|(e.descriptor?8:0);
    const local=Buffer.alloc(30), c=Buffer.alloc(46); local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(flags,6);local.writeUInt16LE(method,8);if(!e.descriptor){local.writeUInt32LE(crc(raw),14);local.writeUInt32LE(packed.length,18);local.writeUInt32LE(size,22);}local.writeUInt16LE(name.length,26);
    c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(flags,8);c.writeUInt16LE(method,10);c.writeUInt32LE(crc(raw),16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(size,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);
    const desc=e.descriptor?Buffer.alloc(16):Buffer.alloc(0);if(e.descriptor){desc.writeUInt32LE(0x08074b50);desc.writeUInt32LE(crc(raw),4);desc.writeUInt32LE(packed.length,8);desc.writeUInt32LE(size,12);}
    locals.push(local,name,packed,desc);centrals.push(c,name);offset+=local.length+name.length+packed.length+desc.length;
  }
  const directory=Buffer.concat(centrals), end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(items.length,8);end.writeUInt16LE(items.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,directory,end]);
}
const defaultPart={name:'xl/workbook.xml',data:'hello world'};
test('XLSX ZIP: stored part and missing part',async()=>{const z=openPopulationZip(archive([defaultPart]));assert.deepEqual(z.names(),[defaultPart.name]);assert.equal(new TextDecoder().decode(await z.read(defaultPart.name)),defaultPart.data);await assert.rejects(z.read('missing'),/missing part/);});
test('XLSX ZIP: deflated part',async()=>{const z=openPopulationZip(archive([{...defaultPart,deflate:true}]));assert.equal(new TextDecoder().decode(await z.read(defaultPart.name)),defaultPart.data);});
test('XLSX ZIP: data descriptor',async()=>{const z=openPopulationZip(archive([{...defaultPart,deflate:true,descriptor:true}]));assert.equal(new TextDecoder().decode(await z.read(defaultPart.name)),defaultPart.data);});
test('XLSX ZIP: caller mutation cannot change checked data',async()=>{const b=archive([defaultPart]);const z=openPopulationZip(b);b.fill(0);assert.equal(new TextDecoder().decode(await z.read(defaultPart.name)),defaultPart.data);});
test('XLSX ZIP: corrupted payload rejected',async()=>{const b=archive([defaultPart]);b[30+defaultPart.name.length]^=1;const z=openPopulationZip(b);await assert.rejects(z.read(defaultPart.name),/CRC/);});
test('XLSX ZIP: actual decompression cannot exceed declared size',async()=>{const z=openPopulationZip(archive([{...defaultPart,deflate:true,size:1}]));await assert.rejects(z.read(defaultPart.name),/expanded/);});
test('XLSX ZIP: wrong declared length rejected',async()=>{const z=openPopulationZip(archive([{...defaultPart,deflate:true,size:99}]));await assert.rejects(z.read(defaultPart.name),/size mismatch/);});
test('XLSX ZIP: malformed archive rejected',()=>assert.throws(()=>openPopulationZip(new Uint8Array(100)),/end record/));
test('XLSX ZIP: oversized archive rejected',()=>assert.throws(()=>openPopulationZip(new Uint8Array(XLSX_MAX_BYTES+1)),/size/));
test('XLSX ZIP: encrypted archive rejected',()=>assert.throws(()=>openPopulationZip(archive([{...defaultPart,flags:1}])),/flags/));
test('XLSX ZIP: oversized expanded part rejected',()=>assert.throws(()=>openPopulationZip(archive([{...defaultPart,deflate:true,size:5*1024*1024}])),/limit/));
test('XLSX ZIP: cumulative expanded limit',()=>assert.throws(()=>openPopulationZip(archive(Array.from({length:6},(_,i)=>({name:`p${i}`,data:'a',deflate:true,size:4*1024*1024})))),/expanded archive/));
test('XLSX ZIP: entry limit',()=>assert.throws(()=>openPopulationZip(archive(Array.from({length:129},(_,i)=>({name:`p${i}`,data:'a'})))),/entry count/));
for(const name of ['../outside','/absolute','xl\\bad','xl/vbaProject.bin','xl/externalLinks/externalLink1.xml','xl/embeddings/file.xml'])test(`XLSX ZIP: rejects ${name}`,()=>assert.throws(()=>openPopulationZip(archive([{name,data:'a'}]))));
test('XLSX ZIP: duplicate part rejected',()=>assert.throws(()=>openPopulationZip(archive([defaultPart,defaultPart])),/duplicate/));
const header={row:1,cells:['year','population'] as const};
const row=(r:number,y:string|number|null,p:string|number|null)=>({row:r,cells:[y,p] as const});
test('XLSX rows: exact integer endpoints, sorted',()=>{const x=populationFromXlsxRows([header,row(2,2025,1123693),row(3,2008,851292)]);assert.deepEqual(x.rows,[{year:2008,population:851292},{year:2025,population:1123693}]);});
test('XLSX rows: reverse header, blank row and digit text',()=>{const x=populationFromXlsxRows([row(1,null,null),row(2,'population','year'),row(4,'851292','2008'),row(7,1123693,2025)]);assert.equal(x.last.population,1123693);});
test('XLSX rows: duplicate year gives physical row',()=>assert.throws(()=>populationFromXlsxRows([header,row(5,2025,100),row(9,2025,200)]),/Worksheet row 9/));
test('XLSX rows: missing cell',()=>assert.throws(()=>populationFromXlsxRows([header,row(3,2025,null)]),/Row 3/));
for(const value of [0,-1,1.5,Infinity,NaN,Number.MAX_SAFE_INTEGER+1,'1,234','=1+2','1.234','1e3'])test(`XLSX rows: rejects population ${String(value)}`,()=>assert.throws(()=>populationFromXlsxRows([header,row(2,2024,100),row(3,2025,value)])));
test('XLSX rows: minimum observation count',()=>assert.throws(()=>populationFromXlsxRows([header,row(2,2025,200)]),/At least two/));
test('XLSX rows: rejects unsorted row references',()=>assert.throws(()=>populationFromXlsxRows([header,row(3,2024,100),row(2,2025,200)]),/row order/));
test('XLSX rows: row limit',()=>assert.throws(()=>populationFromXlsxRows(Array.from({length:10002},(_,i)=>row(i+1,1,1))),/Too many/));
test('XLSX rows: multiline text is not accepted as a literal integer',()=>assert.throws(()=>populationFromXlsxRows([header,row(2,2008,'1\n2'),row(3,2025,200)]),/multiline/));
