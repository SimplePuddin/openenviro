/** A local Studio extension. No CDN, new dependencies or PWA asset exclusions.
 * Build to a fresh version directory. Do not replace an installed module. */
import {build} from 'vite'
import {createHash} from 'node:crypto'
import {readFile,writeFile,mkdir,statfs,realpath,rename,mkdtemp,rmdir} from 'node:fs/promises'
import {dirname,join,resolve,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
import {poolPropertyLiterals} from './compactPropertyLiterals.mjs'
const web=dirname(dirname(fileURLToPath(import.meta.url)))
const target=resolve(process.argv[2]),dir=await realpath(dirname(target))
const rel=relative(resolve(web,'../..'),dir)
assert(rel==='..'||rel.startsWith('..'+(process.platform==='win32'?'\\':'/'))||isAbsolute(rel),'Use a separate install directory outside the checkout')
const disk=await statfs(dir)
assert(disk.bavail*disk.bsize>4*1024*1024,'Insufficient storage for module staging')
const page=async n=>readFile(join(web,'dist',n))
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const manifest=await page('openenviro-shell.json')
const files={}
for(const {path,size,sha256} of JSON.parse(manifest).entries){
  const data=await page(path)
  assert.equal(data.length,size)
  assert.equal(hash(data),sha256)
}
const tmp=await mkdtemp(join(dir,'.oe-impact-'))
const out=join(tmp,'v1')
await mkdir(out)
await build({
  root:web,configFile:false,publicDir:false,mode:'production',
  // Share repeated strings and property keys after minification. The local
  // module is self-contained, so the literal table needs no chunk loader.
  plugins:[{
    name:'oe-local-studio-literals',
    generateBundle({format},bundle){
      const chunks=Object.values(bundle).filter(item=>item.type==='chunk')
      assert.equal(format,'es')
      assert.equal(chunks.length,1,'Expected one local Studio module')
      const [chunk]=chunks
      assert.equal(chunk.fileName,'impact.js')
      assert.equal(chunk.imports.length+chunk.dynamicImports.length,0,'Local Studio module must be standalone')
      const pooled=poolPropertyLiterals(chunk.code,chunk.fileName)
      if(pooled)chunk.code=pooled.code
    },
  }],
  define:{'process.env.NODE_ENV':JSON.stringify('production')},
  build:{outDir:out,emptyOutDir:false,target:'es2023',minify:true,rolldownOptions:{output:{minify:true}},
    lib:{entry:join(web,'src/buyerModule.tsx'),formats:['es'],fileName:'impact',cssFileName:'impact'}}
})
for(const f of ['impact.js','impact.css']){
  const raw=await readFile(join(out,f))
  assert(raw.length>0 && raw.length<=300000)
  files[f]={size:raw.length,sha256:hash(raw)}
}
const record={schema:'oe-local-module/1',contract:'buyer-impact/1',version:1,
  shell:hash(manifest),worker:hash(await page('sw.js')),files}
const bytes=JSON.stringify(record)+'\n'
await writeFile(join(out,'module.json'),bytes,{flag:'wx'})
await mkdir(target)
await rename(out,join(target,'v1'))
await rmdir(tmp)
console.log('MODULE',hash(bytes),record)
