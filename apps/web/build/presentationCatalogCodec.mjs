/** Build-only, deterministic compression for the fixed authored presentation catalog.
 * The emitted decoder uses only standard synchronous browser primitives.
 */
import {deflatePresentation} from './presentationDeflate.mjs';
const MAX_BYTES = 262144;

/** Decode a bounded raw DEFLATE stream. Kept self-contained for emission. */
export function decodeCatalogPayload(encoded) {
  if (typeof encoded !== 'string' || encoded.length < 5 || encoded.length > 333000 || (encoded.length - 5) % 5 !== 0) throw new Error('Invalid presentation catalog encoding');
  const alphabet = '!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxy';
  const word = position => {
    let value = 0;
    for (let offset = 0; offset < 5; offset++) {
      const digit = alphabet.indexOf(encoded[position + offset]);
      if (digit < 0) throw new Error('Invalid presentation catalog character');
      value = value * 85 + digit;
    }
    if (value > 4294967295) throw new Error('Invalid presentation catalog word');
    return value;
  };
  const sourceLength = word(0);
  if (sourceLength > 266240 || encoded.length !== 5 + Math.ceil(sourceLength / 4) * 5) throw new Error('Invalid presentation catalog size');
  const source = new Uint8Array(sourceLength);
  for (let input = 5, output = 0; input < encoded.length; input += 5) {
    const value = word(input);
    for (let offset = 0; offset < 4; offset++, output++) {
      const byte = value >>> (24 - offset * 8) & 255;
      if (output < source.length) source[output] = byte;
      else if (byte !== 0) throw new Error('Invalid presentation catalog padding');
    }
  }
  return decodeCatalogBytes(source);
}

/** Direct bounded binary transport for fixed generated assets. */
export function decodeCatalogBytes(source) {
  if (!(source instanceof Uint8Array) || source.length < 4 || source.length > 266240) throw new Error('Invalid presentation catalog byte length');
  const length = new DataView(source.buffer,source.byteOffset,source.byteLength).getUint32(0);
  if (length > 262144) throw new Error('Presentation catalog exceeds its byte limit');
  const output = new Uint8Array(length);
  let input=4,written=0,buffer=0,available=0,last=0;
  const bits=count=>{while(available<count){if(input>=source.length)throw new Error('Truncated presentation catalog bits');buffer|=source[input++]<<available;available+=8;}const value=buffer&((1<<count)-1);buffer>>>=count;available-=count;return value;};
  const tree=(lengths,kind)=>{
    const counts=new Uint16Array(16),next=new Uint16Array(16),nodes=[-1,-1];let used=0,maximum=0,slots=1,code=0;
    for(const n of lengths){if(n>15)throw new Error('Invalid presentation catalog code length');if(n){counts[n]++;used++;maximum=Math.max(maximum,n);}}
    if(!used&&kind!=='distance')throw new Error('Missing presentation catalog codes');
    for(let n=1;n<=15;n++){slots=slots*2-counts[n];if(slots<0)throw new Error('Oversubscribed presentation catalog tree');code=(code+counts[n-1])*2;next[n]=code;}
    if(used&&slots>0&&!(kind!=='codes'&&used===1&&counts[1]===1))throw new Error('Incomplete presentation catalog tree');
    for(let symbol=0;symbol<lengths.length;symbol++)if(lengths[symbol]){
      const code=next[lengths[symbol]]++;let node=0;
      for(let depth=lengths[symbol]-1;depth>=0;depth--){
        const edge=node*2+(code>>>depth&1);
        if(depth===0)nodes[edge]=-symbol-2;
        else{if(nodes[edge]===-1){nodes[edge]=nodes.length/2;nodes.push(-1,-1);}node=nodes[edge];}
      }
    }
    return {nodes,maximum};
  };
  const symbol=table=>{let node=0;for(let n=0;n<table.maximum;n++){node=table.nodes[node*2+bits(1)];if(node===-1)break;if(node<0)return -node-2;}throw new Error('Invalid presentation catalog code');};
  while(!last){
    last=bits(1);const type=bits(2);let literals,distances;
    if(type===0){
      buffer=0;available=0;const size=bits(16),inverse=bits(16);
      if((size^65535)!==inverse||input+size>source.length||written+size>length)throw new Error('Invalid presentation catalog stored block');
      output.set(source.subarray(input,input+size),written);input+=size;written+=size;continue;
    }
    if(type===1){literals=tree(Array.from({length:288},(_,i)=>i<144?8:i<256?9:i<280?7:8),'literal');distances=tree(new Uint8Array(32).fill(5),'distance');}
    else if(type===2){
      const litCount=bits(5)+257,distCount=bits(5)+1,codeCount=bits(4)+4;
      if(litCount>286)throw new Error('Invalid presentation catalog literal count');
      const order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],codeLengths=new Uint8Array(19);
      for(let n=0;n<codeCount;n++)codeLengths[order[n]]=bits(3);
      const codes=tree(codeLengths,'codes'),lengths=[];
      while(lengths.length<litCount+distCount){
        const value=symbol(codes);
        if(value<16)lengths.push(value);
        else{
          if(value===16&&!lengths.length)throw new Error('Missing presentation catalog repeated length');
          const count=value===16?bits(2)+3:value===17?bits(3)+3:bits(7)+11,fill=value===16?lengths[lengths.length-1]:0;
          if(lengths.length+count>litCount+distCount)throw new Error('Invalid presentation catalog length repeat');
          for(let n=0;n<count;n++)lengths.push(fill);
        }
      }
      if(!lengths[256])throw new Error('Missing presentation catalog end code');
      literals=tree(lengths.slice(0,litCount),'literal');distances=tree(lengths.slice(litCount),'distance');
    }else throw new Error('Invalid presentation catalog block type');
    for(;;){
      const code=symbol(literals);
      if(code===256)break;
      if(code<256){if(written>=length)throw new Error('Invalid presentation catalog literal');output[written++]=code;continue;}
      if(code>285)throw new Error('Invalid presentation catalog length code');
      const extra=code<=264||code===285?0:(code-261)>>2,size=code===285?258:code<=264?code-254:((4+((code-265)&3))<<extra)+3+bits(extra);
      const d=symbol(distances);if(d>29)throw new Error('Invalid presentation catalog distance code');
      const distExtra=d<4?0:(d>>1)-1,distance=d<4?d+1:((2+(d&1))<<distExtra)+1+bits(distExtra);
      if(distance>written||written+size>length)throw new Error('Invalid presentation catalog match');
      for(let n=0;n<size;n++){output[written]=output[written-distance];written++;}
    }
  }
  if(written!==length||input!==source.length||buffer!==0)throw new Error('Incomplete or trailing presentation catalog data');
  return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(output);
}

/** Pure JavaScript compression keeps bytes independent of native zlib versions. */
export function encodeCatalogPayload(text) {
  if (typeof text !== 'string') throw new TypeError('Catalog text must be a string');
  const data = new TextEncoder().encode(text);
  if (data.length > MAX_BYTES) throw new RangeError('Catalog text exceeds its byte limit');
  if (new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(data) !== text) throw new TypeError('Catalog text contains an unpaired surrogate');
  const compressed=deflatePresentation(data),result=new Uint8Array(4+compressed.length);
  new DataView(result.buffer).setUint32(0,data.length);result.set(compressed,4);
  const alphabet = '!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxy';
  const words = [];
  const append = value => {
    let word = '';
    for (let index = 0; index < 5; index++) { word = alphabet[value % 85] + word; value = Math.floor(value / 85); }
    words.push(word);
  };
  append(result.length);
  for (let index = 0; index < result.length; index += 4) append(result[index] * 16777216 + (result[index + 1] ?? 0) * 65536 + (result[index + 2] ?? 0) * 256 + (result[index + 3] ?? 0));
  return words.join('');
}

export const CATALOG_DECODER_MODULE = 'virtual:openenviro-presentation-catalog-decoder';

export function catalogDecoderModule() { return `export ${decodeCatalogBytes.toString()}\nexport ${decodeCatalogPayload.toString()}\n`; }

const expression = (value, sharedDecoder) => {
  const original = JSON.stringify(value), encoded = encodeCatalogPayload(original);
  if (decodeCatalogPayload(encoded) !== original) throw new Error('Presentation catalog did not reproduce exactly');
  return `JSON.parse(${sharedDecoder ? 'decodeCatalogPayload' : `((decodeCatalogBytes)=>(${decodeCatalogPayload.toString()}))(${decodeCatalogBytes.toString()})`}(${JSON.stringify(encoded)}))`;
};
const imports = sharedDecoder => sharedDecoder ? `import {decodeCatalogPayload} from ${JSON.stringify(CATALOG_DECODER_MODULE)};\n` : '';

/** Accept only the catalog's authored JSON literal, never execute source text. */
export function compilePresentationCatalog(source, sharedDecoder = false) {
  const prefix = 'export const DISPLAY_LABELS: Readonly<Record<string, readonly [string, string]>> = Object.freeze(';
  const start = source.indexOf(prefix), end = source.lastIndexOf(');');
  if (start < 0 || source.indexOf(prefix, start + 1) !== -1 || !/^\s*(?:\/\*[\s\S]*?\*\/\s*)*$/.test(source.slice(0, start)) || source.slice(end + 2).trim()) throw new Error('Unexpected presentation catalog source structure');
  const labels = JSON.parse(source.slice(start + prefix.length, end));
  if (labels === null || typeof labels !== 'object' || Array.isArray(labels)) throw new Error('Presentation catalog must be an object');
  const entries = Object.entries(labels);
  if (!entries.length || entries.some(([key, pair]) => !key.trim() || key === '__proto__' || !Array.isArray(pair) || pair.length !== 2 || pair.some(value => typeof value !== 'string' || !value.trim()))) throw new Error('Invalid authored presentation catalog entry');
  // Adjacent values in one language share more DEFLATE history. Reconstruct the
  // original ordinary object, key order and pair arrays before exposing it.
  const columns=[entries.map(([key])=>key),entries.map(([,pair])=>pair[0]),entries.map(([,pair])=>pair[1])];
  return `${imports(sharedDecoder)}const columns=${expression(columns,sharedDecoder)};\nexport const DISPLAY_LABELS=Object.freeze(Object.fromEntries(columns[0].map((key,index)=>[key,[columns[1][index],columns[2][index]]])));\n`;
}

/** The three small foundation objects use the same fixed source grammar. */
export function compileFoundationCatalogs(source, sharedDecoder = false) {
  const matches = [...source.matchAll(/export const (EN_MESSAGES|TR_MESSAGES|DE_MESSAGES) = Object\.freeze\((\{[\s\S]*?\}) (?:as const|satisfies MessageCatalog)\);/g)];
  if (matches.length !== 3 || matches.map(match => match[1]).join(',') !== 'EN_MESSAGES,TR_MESSAGES,DE_MESSAGES') throw new Error('Unexpected foundation catalog source structure');
  let remaining = source;
  for (const match of matches) remaining = remaining.replace(match[0], '');
  remaining = remaining.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s/g, '');
  if (remaining !== 'exporttypeMessageKey=keyoftypeofEN_MESSAGES;exporttypeMessageCatalog=Readonly<Record<MessageKey,string>>;') throw new Error('Unsupported foundation catalog statement');
  const catalogs = matches.map(match => JSON.parse(match[2].replace(/,\s*}$/, '}')));
  const keys = Object.keys(catalogs[0]);
  if (!keys.length || keys.some(key => !key.trim() || key === '__proto__') || catalogs.some(catalog => Object.keys(catalog).join('\0') !== keys.join('\0') || Object.values(catalog).some(value => typeof value !== 'string' || !value.trim()))) throw new Error('Invalid foundation catalog entries');
  return `${imports(sharedDecoder)}const catalogs=${expression(catalogs,sharedDecoder)};\nexport const EN_MESSAGES=Object.freeze(catalogs[0]);\nexport const TR_MESSAGES=Object.freeze(catalogs[1]);\nexport const DE_MESSAGES=Object.freeze(catalogs[2]);\n`;
}
