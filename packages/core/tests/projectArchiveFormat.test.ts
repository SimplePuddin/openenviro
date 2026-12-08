import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeProjectZip, encodeProjectZip, parseProjectJson, readProjectJson, projectJsonBytes, projectResultsAgree, projectSha256, serializeProjectJson, PROJECT_ARCHIVE_MAX_BYTES, PROJECT_ARCHIVE_PART_MAX_BYTES } from '../src/projectArchiveFormat.ts';
const part = () => ({ 'manifest.json': projectJsonBytes({ version: 1 }), 'project.json': projectJsonBytes({ city: 'İstanbul / München / 教学', amount: 0 }), 'results.json': projectJsonBytes({ status: 'MISSING_INPUT', result: null }) });
test('portable STORE framing is deterministic and carries exact Unicode data without extraction', () => {
  const parts = part(), bytes = encodeProjectZip(parts);
  assert.deepEqual(bytes, encodeProjectZip(part()));
  for (const name of ['manifest.json', 'project.json', 'results.json'] as const) assert.deepEqual(decodeProjectZip(bytes)[name], parts[name]);
  assert.equal((readProjectJson(decodeProjectZip(bytes)['project.json']) as { city: string }).city, 'İstanbul / München / 教学');
});
test('SHA-256 uses exact UTF-8 bytes, not a claimed content label', async () => {
  assert.equal(await projectSha256(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
test('strict JSON accepts numeric zero and a missing null as different values', () => {
  const v = parseProjectJson('{"zero":-0,"missing":null,"scientific":1e-7,"text":"\\uD83D\\uDE00"}') as Record<string, unknown>;
  assert.equal(v.zero, 0); assert.equal(v.missing, null); assert.equal(v.scientific, 1e-7); assert.equal(v.text, '😀');
  assert.equal(serializeProjectJson({ b: 2, a: 1 }), '{"a":1,"b":2}\n');
});
for (const [label, raw] of [
  ['duplicate', '{"x":1,"x":2}'], ['escaped duplicate', '{"x":1,"\\u0078":2}'], ['nested duplicate', '{"a":{"x":0,"x":1}}'],
  ['prototype', '{"__proto__":{"a":1}}'], ['constructor', '{"constructor":{}}'], ['nonfinite', '1e999'], ['NaN', 'NaN'],
  ['trailing', '{} true'], ['trailing comma', '[1,]'], ['unpaired surrogate', '"\\ud800"'], ['unescaped newline', '"a\nb"'],
  ['bad escape', '"\\x20"'], ['unterminated', '"abc\\'], ['leading zero', '01'], ['leading plus', '+1'], ['BOM', '\ufeff{}'],
  ['depth', '['.repeat(26)+'0'+']'.repeat(26)], ['huge string', '"'+'a'.repeat(16385)+'"'],
] as const) test('JSON rejects ' + label, () => assert.throws(() => parseProjectJson(raw)));
test('JSON serializer rejects nonfinite, accessors, inherited records and sparse arrays before invoking them', () => {
  for (const value of [NaN, Infinity, undefined, Object.create({ x: 1 }), { get secret() { throw new Error('getter executed'); } }, new Array(1), ['\ud800']]) assert.throws(() => serializeProjectJson(value));
  assert.throws(() => readProjectJson(new Uint8Array([0xff, 0xfe])));
  assert.throws(() => readProjectJson(new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d])));
});
test('JSON writer rejects unpaired surrogates in object keys before creating an unreadable record',()=>{
  assert.throws(()=>serializeProjectJson({['\ud800']:1}),/key string/);
});
test('JSON writer applies the same UTF16 bound to object keys and values',()=>{
  assert.throws(()=>serializeProjectJson({['a'.repeat(16385)]:1}),/key string/);
  const key='😀'.repeat(8192);assert.equal((parseProjectJson(serializeProjectJson({[key]:1})) as Record<string,number>)[key],1);
});
test('JSON readers and writers reject escaped forbidden controls in both values and keys',()=>{
  for(const value of ['\u0000','\u0008','\u000b','\u000c','\u000e','\u001f']){
    assert.throws(()=>parseProjectJson(JSON.stringify(value)),/invalid string/);
    assert.throws(()=>parseProjectJson(JSON.stringify({[value]:1})),/invalid string/);
    assert.throws(()=>serializeProjectJson(value),/invalid string/);
    assert.throws(()=>serializeProjectJson({[value]:1}),/key string/);
  }
});
test('JSON keeps escaped tab LF CR and valid astral characters unchanged',()=>{
  const key='tab\tline\nreturn\r😀',value='İstanbul\tMünchen\n教学\r😀';
  const parsed=parseProjectJson(serializeProjectJson({[key]:value})) as Record<string,string>;
  assert.deepEqual(Object.keys(parsed),[key]);assert.equal(parsed[key],value);
});
for (const [label, mutate] of [
  ['CRC corruption', (b: Uint8Array) => { b[43] ^= 1; }],
  ['encryption', (b: Uint8Array) => { b[6] |= 1; }],
  ['compression', (b: Uint8Array) => { b[8] = 8; }],
  ['local name mismatch', (b: Uint8Array) => { b[30] = 46; }],
  ['entry count', (b: Uint8Array) => { b[b.length - 12] = 4; }],
  ['descriptor', (b: Uint8Array) => { b[6] |= 8; }],
  ['extra field', (b: Uint8Array) => { b[28] = 1; }],
  ['ZIP64', (b: Uint8Array) => { b[4] = 45; }],
  ['central offset', (b: Uint8Array) => { b[b.length - 6] ^= 1; }],
  ['symlink attributes', (b: Uint8Array) => { const v = new DataView(b.buffer); const c = v.getUint32(b.length - 6, true); v.setUint32(c + 38, 0xa1ff0000, true); }],
  ['duplicate entry name', (b: Uint8Array) => { const v = new DataView(b.buffer); const c = v.getUint32(b.length - 6, true); b[c + 46] = 120; }],
  ['unknown part', (b: Uint8Array) => { b[30] = 120; const v = new DataView(b.buffer); const c = v.getUint32(b.length - 6, true); b[c + 46] = 120; }],
] as const) test('archive rejects ' + label, () => { const b = encodeProjectZip(part()); mutate(b); assert.throws(() => decodeProjectZip(b)); });
test('archive rejects truncation, unlisted prefix/trailing bytes and declared decompression bombs', () => {
  const b = encodeProjectZip(part());
  for (const bad of [b.slice(1), b.slice(0, -1), new Uint8Array([0, ...b]), new Uint8Array([...b, 0]), new Uint8Array(PROJECT_ARCHIVE_MAX_BYTES + 1)]) assert.throws(() => decodeProjectZip(bad));
  const p = part(); p['project.json'] = new Uint8Array(PROJECT_ARCHIVE_PART_MAX_BYTES + 1); assert.throws(() => encodeProjectZip(p));
});
test('result comparison requires complete structure and exact decisions while allowing bounded cross-language roundoff', () => {
  assert.ok(projectResultsAgree({ status: 'READY', x: 1e6 }, { status: 'READY', x: 1e6 + 1e-5 }));
  for (const bad of [{ status: 'INVALID', x: 1e6 }, { status: 'READY', x: 1e6 + 1 }, { status: 'READY' }, { status: 'READY', x: '1000000' }, { status: 'READY', x: NaN }, { status: 'READY', x: 1e6, extra: 0 }]) assert.equal(projectResultsAgree({ status: 'READY', x: 1e6 }, bad), false);
});
