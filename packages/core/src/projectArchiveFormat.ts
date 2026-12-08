/** Private project archive primitives. Strict STORE subset; never extract, fetch or execute. */
export const PROJECT_ARCHIVE_MAX_BYTES = 1024 * 1024;
export const PROJECT_ARCHIVE_PART_MAX_BYTES = 512 * 1024;
export const PROJECT_ARCHIVE_NAMES = ['manifest.json', 'project.json', 'results.json'] as const;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RangeError('OpenEnviro archive: ' + message);
}
function validJsonString(value: string): boolean {
  return value.length <= 16384 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(value);
}

/** Bounded JSON parser with duplicate-key rejection, including escaped duplicates. */
export function parseProjectJson(text: string): unknown {
  check(typeof text === 'string' && encoder.encode(text).length <= PROJECT_ARCHIVE_PART_MAX_BYTES, 'JSON size');
  let position = 0, nodes = 0;
  const whitespace = () => { while (position < text.length && /[ \t\r\n]/.test(text[position]!)) position++; };
  const string = (): string => {
    check(text[position] === '"', 'expected JSON string');
    const start = position++;
    while (position < text.length) {
      const char = text[position++]!;
      if (char === '\\') { position++; continue; }
      if (char === '"') {
        const value: unknown = JSON.parse(text.slice(start, position));
        check(typeof value === 'string' && validJsonString(value), 'invalid string');
        return value;
      }
      check(char.charCodeAt(0) >= 32, 'control character');
    }
    throw new RangeError('OpenEnviro archive: unterminated string');
  };
  const value = (depth: number): unknown => {
    check(depth <= 24 && ++nodes <= 50000, 'JSON complexity');
    whitespace(); const first = text[position];
    if (first === '"') return string();
    if (first === '{') {
      position++; whitespace(); const result: Record<string, unknown> = Object.create(null);
      if (text[position] === '}') { position++; return result; }
      while (true) {
        whitespace(); const key = string();
        check(!['__proto__', 'prototype', 'constructor'].includes(key) && !Object.hasOwn(result, key), 'unsafe or duplicate JSON key');
        whitespace(); check(text[position++] === ':', 'expected colon'); result[key] = value(depth + 1);
        whitespace(); const next = text[position++]; if (next === '}') return result;
        check(next === ',', 'expected object separator');
      }
    }
    if (first === '[') {
      position++; whitespace(); const result: unknown[] = [];
      if (text[position] === ']') { position++; return result; }
      while (true) {
        result.push(value(depth + 1)); whitespace(); const next = text[position++];
        if (next === ']') return result; check(next === ',', 'expected array separator');
      }
    }
    for (const [literal, decoded] of [['true', true], ['false', false], ['null', null]] as const) {
      if (text.startsWith(literal, position)) { position += literal.length; return decoded; }
    }
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(position));
    check(match, 'invalid JSON value'); position += match[0].length;
    const number = Number(match[0]); check(Number.isFinite(number), 'nonfinite JSON number');
    return Object.is(number, -0) ? 0 : number;
  };
  const parsed = value(0); whitespace(); check(position === text.length, 'trailing JSON data'); return parsed;
}

/** Sorted object keys and finite JSON; digest always covers exact emitted UTF-8 bytes.
 * Equivalent numeric lexemes from another writer are accepted, not falsely byte-normalized.
 */
export function serializeProjectJson(value: unknown): string {
  let nodes = 0;
  function normalize(input: unknown, depth: number): unknown {
    check(depth <= 24 && ++nodes <= 50000, 'JSON complexity');
    if (input === null || typeof input === 'boolean') return input;
    if (typeof input === 'number') { check(Number.isFinite(input), 'nonfinite JSON number'); return Object.is(input, -0) ? 0 : input; }
    if (typeof input === 'string') { check(validJsonString(input), 'invalid string'); return input; }
    if (Array.isArray(input)) {
      check(Object.keys(input).length === input.length && Reflect.ownKeys(input).length === input.length + 1, 'sparse or extended JSON array');
      return Array.from({ length: input.length }, (_, index) => {
        const descriptor = Object.getOwnPropertyDescriptor(input, String(index));
        check(descriptor && 'value' in descriptor, 'array accessor is not JSON');
        return normalize(descriptor.value, depth + 1);
      });
    }
    check(typeof input === 'object' && input !== null && [Object.prototype, null].includes(Object.getPrototypeOf(input)), 'plain JSON object required');
    const result: Record<string, unknown> = Object.create(null);
    check(Reflect.ownKeys(input).length === Object.keys(input).length, 'non-JSON properties');
    for (const key of Object.keys(input).sort()) {
      check(validJsonString(key), 'invalid JSON key string');
      check(!['__proto__', 'prototype', 'constructor'].includes(key), 'unsafe JSON key');
      const descriptor = Object.getOwnPropertyDescriptor(input, key)!;
      check('value' in descriptor, 'accessor is not JSON'); result[key] = normalize(descriptor.value, depth + 1);
    }
    return result;
  }
  const text = JSON.stringify(normalize(value, 0)) + '\n';
  check(encoder.encode(text).length <= PROJECT_ARCHIVE_PART_MAX_BYTES, 'JSON size'); return text;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let c = index; for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0;
});
export function projectCrc32(bytes: Uint8Array): number {
  let c = 0xffffffff; for (const byte of bytes) c = crcTable[(c ^ byte) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
}
export async function projectSha256(bytes: Uint8Array): Promise<string> {
  const data = new Uint8Array(bytes);
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data));
  return Array.from(hash, value => value.toString(16).padStart(2, '0')).join('');
}
export function projectJsonBytes(value: unknown): Uint8Array { return encoder.encode(serializeProjectJson(value)); }
export function readProjectJson(bytes: Uint8Array): unknown { return parseProjectJson(decoder.decode(bytes)); }

export type ProjectArchiveParts = Record<typeof PROJECT_ARCHIVE_NAMES[number], Uint8Array>;
/** Fixed names, no metadata, deterministic 1980-01-01 DOS date. */
export function encodeProjectZip(parts: ProjectArchiveParts): Uint8Array {
  check(Object.keys(parts).length === 3 && PROJECT_ARCHIVE_NAMES.every(name => Object.hasOwn(parts, name)), 'entry list');
  const chunks: Uint8Array[] = [], directory: Uint8Array[] = [];
  let offset = 0, centralSize = 0;
  for (const name of PROJECT_ARCHIVE_NAMES) {
    const data = parts[name], encoded = encoder.encode(name);
    check(data instanceof Uint8Array && data.length > 0 && data.length <= PROJECT_ARCHIVE_PART_MAX_BYTES, 'part size');
    const crc = projectCrc32(data), local = new Uint8Array(30), central = new Uint8Array(46);
    const a = new DataView(local.buffer), b = new DataView(central.buffer);
    a.setUint32(0, 0x04034b50, true); a.setUint16(4, 20, true); a.setUint16(6, 0x800, true); a.setUint16(12, 33, true);
    a.setUint32(14, crc, true); a.setUint32(18, data.length, true); a.setUint32(22, data.length, true); a.setUint16(26, encoded.length, true);
    b.setUint32(0, 0x02014b50, true); b.setUint16(4, 20, true); b.setUint16(6, 20, true); b.setUint16(8, 0x800, true); b.setUint16(14, 33, true);
    b.setUint32(16, crc, true); b.setUint32(20, data.length, true); b.setUint32(24, data.length, true); b.setUint16(28, encoded.length, true); b.setUint32(42, offset, true);
    chunks.push(local, encoded, data); directory.push(central, encoded);
    offset += local.length + encoded.length + data.length; centralSize += central.length + encoded.length;
  }
  check(offset + centralSize + 22 <= PROJECT_ARCHIVE_MAX_BYTES, 'archive size');
  const end = new Uint8Array(22), view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true); view.setUint16(8, 3, true); view.setUint16(10, 3, true); view.setUint32(12, centralSize, true); view.setUint32(16, offset, true);
  const output = new Uint8Array(offset + centralSize + 22); let position = 0;
  for (const chunk of [...chunks, ...directory, end]) { output.set(chunk, position); position += chunk.length; }
  return output;
}

/** Deliberately narrow v1 reader: STORE, three fixed files, contiguous local records.
 * Rejects prefixes/trailing data, extras, comments, compression, descriptors, attrs,
 * symlinks, traversal, duplicates, ZIP64 and unlisted entries before JSON decoding.
 */
export function decodeProjectZip(input: Uint8Array): ProjectArchiveParts {
  check(input instanceof Uint8Array && input.length >= 22 && input.length <= PROJECT_ARCHIVE_MAX_BYTES, 'archive size');
  const bytes = new Uint8Array(input), view = new DataView(bytes.buffer), end = bytes.length - 22;
  const u16 = (p: number) => view.getUint16(p, true), u32 = (p: number) => view.getUint32(p, true);
  check(u32(end) === 0x06054b50 && u16(end + 4) === 0 && u16(end + 6) === 0 && u16(end + 8) === 3 && u16(end + 10) === 3 && u16(end + 20) === 0, 'end record or entry count');
  const start = u32(end + 16); check(start + u32(end + 12) === end, 'central directory');
  let p = start, expectedLocal = 0;
  const result = Object.create(null) as ProjectArchiveParts;
  for (const name of PROJECT_ARCHIVE_NAMES) {
    check(p + 46 <= end && u32(p) === 0x02014b50, 'central entry');
    const length = u16(p + 28), size = u32(p + 24), crc = u32(p + 16), local = u32(p + 42);
    check(u16(p + 4) === 20 && u16(p + 6) === 20 && u16(p + 8) === 0x800 && u16(p + 10) === 0 && u16(p + 12) === 0 && u16(p + 14) === 33, 'unsupported ZIP format');
    check(size > 0 && size <= PROJECT_ARCHIVE_PART_MAX_BYTES && u32(p + 20) === size && length === name.length && p + 46 + length <= end, 'part bounds');
    check(u16(p + 30) === 0 && u16(p + 32) === 0 && u16(p + 34) === 0 && u16(p + 36) === 0 && u32(p + 38) === 0, 'ZIP metadata not allowed');
    check(decoder.decode(bytes.subarray(p + 46, p + 46 + length)) === name && local === expectedLocal && local + 30 + length + size <= start, 'entry name or offset');
    check(u32(local) === 0x04034b50 && u16(local + 4) === 20 && u16(local + 6) === 0x800 && u16(local + 8) === 0 && u16(local + 10) === 0 && u16(local + 12) === 33 && u32(local + 14) === crc && u32(local + 18) === size && u32(local + 22) === size && u16(local + 26) === length && u16(local + 28) === 0, 'local header mismatch');
    check(decoder.decode(bytes.subarray(local + 30, local + 30 + length)) === name, 'local name mismatch');
    const data = bytes.slice(local + 30 + length, local + 30 + length + size); check(projectCrc32(data) === crc, 'CRC mismatch');
    result[name] = data; expectedLocal = local + 30 + length + size; p += 46 + length;
  }
  check(p === end && expectedLocal === start, 'unlisted ZIP data'); return result;
}

export function projectResultsAgree(actual: unknown, recorded: unknown): boolean {
  if (typeof actual === 'number' && typeof recorded === 'number') return Number.isFinite(actual) && Number.isFinite(recorded) && Math.abs(actual - recorded) <= 1e-7 + 1e-10 * Math.max(Math.abs(actual), Math.abs(recorded));
  if (actual === null || recorded === null || typeof actual !== 'object' || typeof recorded !== 'object') return actual === recorded;
  if (Array.isArray(actual) !== Array.isArray(recorded)) return false;
  const a = actual as Record<string, unknown>, b = recorded as Record<string, unknown>;
  const keys = Object.keys(a); return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && projectResultsAgree(a[key], b[key]));
}
