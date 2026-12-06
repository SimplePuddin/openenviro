/** Bounded, read-only ZIP subset for OOXML. No filesystem or network access. */
export const XLSX_MAX_BYTES = 5 * 1024 * 1024;
const MAX_PART = 4 * 1024 * 1024;
const MAX_TOTAL = 20 * 1024 * 1024;
const MAX_ENTRIES = 128;
const CRC = Uint32Array.from({length:256}, (_, i) => {
  let c = i; for (let k=0;k<8;k++) c = (c&1) ? (0xedb88320^(c>>>1)) : (c>>>1); return c>>>0;
});
function crc32(bytes: Uint8Array) { let c=0xffffffff; for (const b of bytes) c=CRC[(c^b)&255]!^(c>>>8); return (c^0xffffffff)>>>0; }
function requireZip(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(`XLSX ZIP: ${message}`); }
type Entry = { start:number; size:number; compressed:number; method:number; crc:number };
export function openPopulationZip(input: Uint8Array) {
  requireZip(input instanceof Uint8Array && input.byteLength >=22 && input.byteLength<=XLSX_MAX_BYTES,'invalid file size');
  const bytes = new Uint8Array(input); // caller cannot mutate checked data
  const view = new DataView(bytes.buffer);
  const u16 = (p:number) => view.getUint16(p,true);
  const u32 = (p:number) => view.getUint32(p,true);
  let end=-1;
  for(let p=bytes.length-22;p>=Math.max(0,bytes.length-22-65535);p--) {
    if(u32(p)===0x06054b50 && p+22+u16(p+20)===bytes.length){end=p;break;}
  }
  requireZip(end>=0,'end record not found');
  const count=u16(end+10), length=u32(end+12), offset=u32(end+16);
  requireZip(u16(end+4)===0 && u16(end+6)===0 && u16(end+8)===count && count>0 && count<=MAX_ENTRIES,'unsupported multi-disk, ZIP64 or entry count');
  requireZip(offset+length===end,'invalid central directory');
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const entries=new Map<string,Entry>(); const ranges:Array<[number,number]>=[];
  let total=0,p=offset;
  for(let i=0;i<count;i++) {
    requireZip(p+46<=end && u32(p)===0x02014b50,'invalid central entry');
    const flags=u16(p+8), method=u16(p+10), crc=u32(p+16), compressed=u32(p+20), size=u32(p+24);
    const nl=u16(p+28), xl=u16(p+30), cl=u16(p+32), local=u32(p+42);
    requireZip(p+46+nl+xl+cl<=end && nl>0 && nl<=240 && u16(p+34)===0,'invalid entry metadata');
    // Only deflate level bits, data descriptor and UTF-8 allowed. No encryption.
    requireZip((flags & ~0x080e)===0 && (method===0||method===8),'unsupported ZIP flags or compression');
    requireZip(size<=MAX_PART && compressed<=XLSX_MAX_BYTES && (method!==0 || size===compressed),'part exceeds limit or invalid length');
    total+=size; requireZip(total<=MAX_TOTAL,'expanded archive exceeds limit');
    const name=decoder.decode(bytes.subarray(p+46,p+46+nl));
    requireZip(/^[A-Za-z0-9_.\-\/[\]]+$/.test(name) && !name.startsWith('/') && !name.includes('//') && !name.split('/').some(s=>s==='.'||s==='..') && !entries.has(name),'unsafe or duplicate part name');
    requireZip(!/vbaProject|externalLinks|embeddings|activeX|\.bin$/i.test(name),'active content or external links not supported');
    requireZip(local+30<=offset && u32(local)===0x04034b50 && u16(local+6)===flags && u16(local+8)===method,'invalid local header');
    const lnl=u16(local+26), lxl=u16(local+28), start=local+30+lnl+lxl;
    requireZip(start+compressed<=offset && lnl===nl && decoder.decode(bytes.subarray(local+30,local+30+lnl))===name,'local name or bounds mismatch');
    if(!(flags&8)) requireZip(u32(local+14)===crc && u32(local+18)===compressed && u32(local+22)===size,'local sizes or CRC mismatch');
    let finish=start+compressed;
    if(flags&8){
      requireZip(finish+12<=offset,'missing data descriptor');
      if(u32(finish)===0x08074b50 && finish+16<=offset && u32(finish+4)===crc && u32(finish+8)===compressed && u32(finish+12)===size) finish+=16;
      else {requireZip(u32(finish)===crc && u32(finish+4)===compressed && u32(finish+8)===size,'invalid data descriptor'); finish+=12;}
    }
    ranges.push([local,finish]); entries.set(name,{start,size,compressed,method,crc}); p+=46+nl+xl+cl;
  }
  requireZip(p===end,'central directory count mismatch');
  ranges.sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<ranges.length;i++) requireZip(ranges[i]![0]>=ranges[i-1]![1],'overlapping ZIP entries');
  async function read(name:string):Promise<Uint8Array> {
    const entry=entries.get(name); requireZip(entry,'missing part '+name);
    const raw=bytes.slice(entry.start,entry.start+entry.compressed);
    let output:Uint8Array;
    if(entry.method===0) output=raw;
    else {
      // Enforce the actual decompressed size, not just the central-directory claim.
      const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const reader=stream.getReader(); output=new Uint8Array(entry.size); let pos=0;
      try { while(true) {const {done,value}=await reader.read(); if(done)break; requireZip(pos+value.byteLength<=output.length,'expanded part exceeds declared size'); output.set(value,pos);pos+=value.byteLength;} requireZip(pos===output.length,'expanded size mismatch'); }
      catch(error){await reader.cancel().catch(()=>undefined);throw error;} finally {reader.releaseLock();}
    }
    requireZip(crc32(output)===entry.crc,'CRC mismatch'); return output;
  }
  return {names:()=>[...entries.keys()], has:(name:string)=>entries.has(name),read};
}
