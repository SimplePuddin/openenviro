/** Deterministic, lossless optional own-project transport; not a PWA asset. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {inflateRawSync} from 'node:zlib';
import {deflatePresentation} from '../../apps/web/build/presentationDeflate.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const [input,output,...rest]=process.argv.slice(2);
assert.ok(input&&output&&!rest.length,'Usage: pack_owned_project HTML NEW_PACK');
const info=lstatSync(input);assert.ok(info.isFile()&&info.size>0&&info.size<=1048576,'Invalid HTML input');
const html=readFileSync(input),text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(html);
assert.deepEqual(Buffer.from(text),html,'Noncanonical UTF-8');
const matches=[...text.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)];assert.equal(matches.length,1);
const [tag,mapText]=matches[0],offset=matches[0].index,map=JSON.parse(mapText);
assert.deepEqual(Object.keys(map),['imports']);assert.equal(JSON.stringify(map),mapText);
const modules=Object.entries(map.imports).map(([key,value])=>{
 assert.match(key,/^oe\/[A-Za-z][A-Za-z0-9]*$/);assert.match(value,/^data:text\/javascript;base64,[A-Za-z0-9+/]+={0,2}$/);
 const bytes=Buffer.from(value.split(',')[1],'base64'),code=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 assert.equal('data:text/javascript;base64,'+Buffer.from(code).toString('base64'),value);return [key,code];
});
assert.equal(modules.length,70);assert.deepEqual(modules.map(x=>x[0]),modules.map(x=>x[0]).sort());
const raw=Buffer.from(JSON.stringify([text.slice(0,offset),modules,text.slice(offset+tag.length)]));assert.ok(raw.length<=1048576);
const blocks=[];for(let i=0;i<raw.length;i+=240000){const part=raw.subarray(i,i+240000),compressed=Buffer.from(deflatePresentation(part));assert.deepEqual(inflateRawSync(compressed,{maxOutputLength:part.length}),part);const header=Buffer.alloc(8);header.writeUInt32BE(part.length,0);header.writeUInt32BE(compressed.length,4);blocks.push(header,compressed);}
const count=Buffer.alloc(4);count.writeUInt32BE(blocks.length/2);const packed=Buffer.concat([Buffer.from('OEHOST1\n'),count,...blocks]);assert.ok(packed.length<=160000,'Optional transport exceeds fixed bound');
writeFileSync(output,packed,{flag:'wx'});console.log(JSON.stringify({status:'PASS',scope:'DETERMINISTIC_HOSTED_TRANSPORT_NOT_BROWSER',htmlBytes:html.length,htmlSha256:sha(html),packBytes:packed.length,packSha256:sha(packed),rawBytes:raw.length,blocks:blocks.length/2,modules:modules.length}));
