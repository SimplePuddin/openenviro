import test from 'node:test'
import assert from 'node:assert/strict'
import {deflateRawSync} from 'node:zlib'
import {catalogDecoderModule,decodeCatalogBytes,decodeCatalogPayload,encodeCatalogPayload} from '../../../apps/web/build/presentationCatalogCodec.mjs'
import {catalogPayloadBytes,presentationDataModule} from '../../../apps/web/build/compactPresentationAssets.mjs'
import {styleRuntimeModule} from '../../../apps/web/build/compactStyleDelivery.mjs'
const frame=(text:string)=>{const raw=Buffer.from(text),header=Buffer.alloc(4);header.writeUInt32BE(raw.length);return Buffer.concat([header,deflateRawSync(raw)])}

test('direct presentation binary decoder accepts independent DEFLATE frames and nonzero byte offsets',async()=>{
 const module=await import('data:text/javascript;base64,'+Buffer.from(catalogDecoderModule()).toString('base64'))
 for(const text of ['', 'OpenEnviro Türkçe Deutsch 雪 🙂', 'a'.repeat(262144)]){
  const bytes=frame(text),padded=Buffer.concat([Buffer.alloc(7,99),bytes,Buffer.alloc(11,42)]),view=padded.subarray(7,7+bytes.length)
  assert.equal(decodeCatalogBytes(view),text);assert.equal(module.decodeCatalogBytes(view),text)
 }
})
test('direct presentation binary decoder preserves strict bounds, truncation, trailing bytes and input types',()=>{
 const raw=frame('validated presentation'),oversize=Buffer.alloc(266241),badHeader=Buffer.from(raw);badHeader.writeUInt32BE(262145)
 for(const data of [Buffer.alloc(0),Buffer.alloc(3),oversize,badHeader,raw.subarray(0,-1),Buffer.concat([raw,Buffer.from([0])]),raw.buffer,{},null])assert.throws(()=>decodeCatalogBytes(data))
})
test('fixed presentation assets use unchanged binary bytes without the redundant base85 runtime round trip',()=>{
 for(const text of ['','abc','İstanbul — Köln','x'.repeat(10000)]){const encoded=encodeCatalogPayload(text);assert.equal(decodeCatalogBytes(catalogPayloadBytes(encoded)),decodeCatalogPayload(encoded))}
 for(const code of [styleRuntimeModule(),presentationDataModule()]){assert.ok(code.includes('decodeCatalogBytes(new Uint8Array('));assert.ok(!code.includes('words.join')&&!code.includes('const alphabet='))}
})
