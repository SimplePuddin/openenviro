/** Permanent startup/offline budgets, using the unmodified production HTML and manifest. */
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {gzipSync} from 'node:zlib'

export const PRODUCT_BUDGETS = Object.freeze({largestJS:500000,initialRaw:800000,initialGzip:270000,offlineBytes:1200000})
export function checkProductAssets(index, files, budgets=PRODUCT_BUDGETS) {
  assert.ok(index.lang==='en'&&index.title.includes('OpenEnviro')&&index.roots===1&&index.description.length>=40,'Missing startup identity')
  const vp=index.viewport.toLowerCase().replace(/\s+/g,'')
  assert.ok(vp.includes('width=device-width')&&vp.includes('initial-scale=1')&&!vp.includes('maximum-scale')&&!vp.includes('user-scalable=no'),'Restrictive viewport')
  assert.ok(index.noscript&&index.ogTitle&&index.ogDescription&&index.ogImage==='https://simplepuddin.github.io/openenviro/icons/icon-512.png','Missing static help or social metadata')
  assert.ok(index.scripts.length===1&&index.scripts.every(s=>s.type==='module'&&s.src),'Unexpected production script')
  const startup=[]
  const resolve=ref=>{
    assert.ok(typeof ref==='string'&&ref.startsWith('/openenviro/'),'External startup resource: '+ref)
    const path=ref.slice('/openenviro/'.length)
    assert.ok(path&&files.has(path),'Missing startup resource: '+path)
    return path
  }
  for(const s of index.scripts)startup.push(resolve(s.src))
  for(const link of index.links){
    if(link.rel==='canonical'){
      assert.equal(link.href,'https://simplepuddin.github.io/openenviro/');continue
    }
    const path=resolve(link.href)
    if(link.rel==='modulepreload')startup.push(path)
  }
  assert.ok(index.links.some(x=>x.rel==='stylesheet')&&index.links.some(x=>x.rel==='manifest'),'Missing stylesheet or manifest')
  assert.ok(startup.length>1&&new Set(startup).size===startup.length&&startup.every(x=>x.startsWith('assets/')&&x.endsWith('.js')),'Invalid initial JS inventory')
  const js=[...files].filter(([n])=>n.startsWith('assets/')&&n.endsWith('.js')).map(([,b])=>b.length)
  const result={largestJS:Math.max(...js),initialRaw:startup.reduce((n,x)=>n+files.get(x).length,0),initialGzip:startup.reduce((n,x)=>n+gzipSync(files.get(x),{level:9}).length,0),offlineBytes:[...files.values()].reduce((n,b)=>n+b.length,0)}
  for(const key of Object.keys(budgets))assert.ok(Number.isFinite(result[key])&&result[key]<=budgets[key],`Product budget exceeded: ${key} ${result[key]} > ${budgets[key]}`)
  return result
}
export async function verifyProductAssets({cdp,dist,shell,pass}) {
  const html=await readFile(join(dist,'index.html'),'utf8')
  const index=await cdp.eval(`(()=>{const doc=new DOMParser().parseFromString(${JSON.stringify(html)},'text/html');const meta=(a,k)=>doc.querySelector('meta['+a+'="'+k+'"]')?.getAttribute('content')??'';return {lang:doc.documentElement.lang,title:doc.title,roots:doc.querySelectorAll('#root').length,description:meta('name','description'),viewport:meta('name','viewport'),noscript:!!doc.querySelector('noscript')?.textContent.trim(),ogTitle:meta('property','og:title'),ogDescription:meta('property','og:description'),ogImage:meta('property','og:image'),scripts:[...doc.querySelectorAll('script')].map(x=>({type:x.type,src:x.getAttribute('src')})),links:[...doc.querySelectorAll('link[href]')].map(x=>({rel:x.rel,href:x.getAttribute('href')}))}})()`)
  const files=new Map()
  for(const path of [...shell.entries.map(x=>x.path),'openenviro-shell.json','sw.js'])files.set(path,await readFile(join(dist,path)))
  const result=checkProductAssets(index,files)
  console.log('PRODUCT STARTUP BUDGETS:',JSON.stringify({...result,measurement:'gzip estimate, not network timing'}))
  pass('Startup, social metadata, local assets and full offline/initial JS budgets verified')
}
