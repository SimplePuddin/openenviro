/** Build-only, deterministic compression for the fixed authored presentation catalog.
 * The emitted decoder uses only standard synchronous browser primitives.
 */
const MAX_BYTES = 262144;

/** Decode a bounded literal/back-reference stream. Kept self-contained for emission. */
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
  if (source.length < 4) throw new Error('Missing presentation catalog header');
  const length = new DataView(source.buffer).getUint32(0);
  if (length > 262144) throw new Error('Presentation catalog exceeds its byte limit');
  const output = new Uint8Array(length);
  let input = 4, written = 0;
  while (input < source.length) {
    const tag = source[input++];
    if (tag < 128) {
      const size = tag + 1;
      if (input + size > source.length || written + size > length) throw new Error('Invalid presentation catalog literal');
      output.set(source.subarray(input, input + size), written);
      input += size; written += size;
    } else {
      const size = (tag & 63) + 3;
      if (input + (tag < 192 ? 1 : 2) > source.length || written + size > length) throw new Error('Invalid presentation catalog match');
      const distance = tag < 192 ? source[input++] + 1 : source[input++] * 256 + source[input++];
      if (distance === 0 || distance > written) throw new Error('Invalid presentation catalog distance');
      for (let offset = 0; offset < size; offset++) {
        output[written] = output[written - distance]; written++;
      }
    }
  }
  if (written !== length) throw new Error('Incomplete presentation catalog');
  return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(output);
}

/** A bounded greedy encoder; bytes and traversal order are independent of locale/OS. */
export function encodeCatalogPayload(text) {
  if (typeof text !== 'string') throw new TypeError('Catalog text must be a string');
  const data = new TextEncoder().encode(text);
  if (data.length > MAX_BYTES) throw new RangeError('Catalog text exceeds its byte limit');
  if (new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(data) !== text) throw new TypeError('Catalog text contains an unpaired surrogate');
  const result = [data.length >>> 24, data.length >>> 16 & 255, data.length >>> 8 & 255, data.length & 255];
  const heads = new Int32Array(65536).fill(-1);
  const previous = new Int32Array(data.length).fill(-1);
  const hash = position => ((data[position] * 251 + data[position + 1]) * 251 + data[position + 2]) & 65535;
  const insert = position => {
    if (position + 2 >= data.length) return;
    const key = hash(position); previous[position] = heads[key]; heads[key] = position;
  };
  let position = 0, literalStart = 0, literals = 0;
  const flush = () => {
    if (!literals) return;
    result.push(literals - 1);
    for (let offset = 0; offset < literals; offset++) result.push(data[literalStart + offset]);
    literals = 0;
  };
  while (position < data.length) {
    let bestLength = 0, bestDistance = 0;
    if (position + 2 < data.length) {
      const maximum = Math.min(66, data.length - position);
      let candidate = heads[hash(position)], probes = 0;
      while (candidate >= 0 && position - candidate <= 65535 && probes++ < 128) {
        let size = 0;
        while (size < maximum && data[candidate + size] === data[position + size]) size++;
        if (size > bestLength && size >= 3) { bestLength = size; bestDistance = position - candidate; }
        if (size === maximum) break;
        candidate = previous[candidate];
      }
    }
    if (bestLength >= 4 || bestLength >= 3 && bestDistance <= 256) {
      flush();
      if (bestDistance <= 256) result.push(bestLength + 125, bestDistance - 1);
      else result.push(bestLength + 189, bestDistance >>> 8, bestDistance & 255);
      for (let offset = 0; offset < bestLength; offset++) insert(position + offset);
      position += bestLength;
    } else {
      if (!literals) literalStart = position;
      literals++; insert(position++);
      if (literals === 128) flush();
    }
  }
  flush();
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

export function catalogDecoderModule() { return `export ${decodeCatalogPayload.toString()}\n`; }

const expression = (value, sharedDecoder) => {
  const original = JSON.stringify(value), encoded = encodeCatalogPayload(original);
  if (decodeCatalogPayload(encoded) !== original) throw new Error('Presentation catalog did not reproduce exactly');
  return `JSON.parse(${sharedDecoder ? 'decodeCatalogPayload' : `(${decodeCatalogPayload.toString()})`}(${JSON.stringify(encoded)}))`;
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
  return `${imports(sharedDecoder)}export const DISPLAY_LABELS=Object.freeze(${expression(labels,sharedDecoder)});\n`;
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
