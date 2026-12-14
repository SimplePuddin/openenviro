/** Explicit host bridge. No external provider by default. Never load code by name. */
import {readFileSync,statSync} from 'node:fs'
import {runToolBounded} from '../../packages/connect/src/execution.mjs'
import {captured,create,recover} from '../unified/session.mjs'
import {readProjectJson} from '../../packages/core/src/projectArchiveFormat.ts'
import {advise} from './intent.mjs'
import {provider} from './providers.mjs'

function bytes(path,max=1048576){
  const st=statSync(path)
  if(!st.isFile()||st.size>max)throw Error('source limit')
  return readFileSync(path)
}
try{
  const [locale,city,settings,kind='offline',name,consent,...extra]=process.argv.slice(2)
  if(!city||!settings||extra.length||!['ollama','openai','offline'].includes(kind))throw Error('usage')
  const session=city.endsWith('.oejournal')&&settings==='-'?
    await recover(new TextDecoder('utf8',{fatal:true}).decode(bytes(city))):
    await create((await captured(bytes(city))).document,{facts:settings==='-'?{}:readProjectJson(bytes(settings,16384))})
  let text=''
  process.stdin.setEncoding('utf8')
  for await(const part of process.stdin){text+=part;if(text.length>1600)throw Error('length')}
  if(kind!=='offline'&&consent!==(kind==='openai'?'--authorize-this-paid-request':'--authorize-this-local-request'))throw Error('consent')
  const model=kind==='offline'?undefined:provider({kind,model:name,consent:req=>req.text===text.trim()&&req.model===name&&req.kind===kind})
  const result=await advise({text:text.trim(),locale,level:'expert',model,run:session.read(),call:runToolBounded})
  process.stdout.write(JSON.stringify(result)+'\n')
}catch{
  console.error('Request rejected. Check bounded inputs, endpoint authorization and project context.')
  process.exitCode=1
}
