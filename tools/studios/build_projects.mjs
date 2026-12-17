/** Rebuild the offline viewer script and its CSP from reviewed source using the locked web toolchain. */
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const {minifySync}=createRequire(new URL('../../apps/web/package.json',import.meta.url))('rolldown/experimental')
const page=new URL('projects.html',import.meta.url)
const read=url=>readFileSync(url,'utf8').replaceAll('\r\n','\n')
const input=read(new URL('projects.js',import.meta.url))
const {code,errors}=minifySync('projects.js',input)
assert.deepEqual(errors,[])
assert.ok(code.length>0&&!/<\/script/i.test(code))
const hash=createHash('sha256').update(code).digest('base64')
const old=read(page)
const next=old.replace(/<script>[\s\S]*?<\/script>/,()=>'<script>'+code+'</script>')
  .replace(/script-src 'sha256-[^']+'/,()=>`script-src 'sha256-${hash}'`)
assert.ok(Buffer.byteLength(next)<=16384,'Project viewer budget')
if(process.argv[2]==='--write')writeFileSync(page,next)
else assert.ok(old===next,'Regenerate the viewer with build_projects.mjs --write')
console.log('Viewer source and CSP:',Buffer.byteLength(next))
