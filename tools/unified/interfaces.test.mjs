import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {Client} from '../../packages/connect/node_modules/@modelcontextprotocol/client/dist/index.mjs'
import {StdioClientTransport} from '../../packages/connect/node_modules/@modelcontextprotocol/client/dist/stdio.mjs'
import {executeTool,listTools} from '../../packages/connect/src/facade.mjs'
import {wteProjectVectors} from '../projects/wte_project_vectors.mjs'
import {encodeWteArchive} from '../../packages/core/src/wteArchive.ts'
import {compute} from './engine.ts'
import {captured} from './session.mjs'
const input='data/projects/synthetic-medium.openenviro'
test('all historical versions replay through Connect without migration',async()=>{
  const paths=[input,...['engineering/connected-analytic','operations/operations-analytic','transport/transport-analytic','material/material-analytic','water/water-analytic','mrf/mrf-teaching','ad/v8-manual'].map(p=>'data/'+p+'.openenviro')]
  const files=paths.map(p=>readFileSync(p))
  files.push(Buffer.from(await encodeWteArchive(wteProjectVectors().find(x=>x.id==='manual-v7').document)))
  for(const [i,bytes] of files.entries()){
    const x=await executeTool('replay_project',{archiveBase64:bytes.toString('base64')})
    assert.equal(x.status,'READY','V'+(i+1))
  }
})
test('original Connect facade, CLI and MCP stdio return the same replay',async t=>{
  const bytes=readFileSync(input),args={archiveBase64:bytes.toString('base64')}
  const c=await executeTool('replay_project',args)
  const a=await compute((await captured(bytes)).document)
  assert.equal(c.status,'READY')
  assert.deepEqual(c.data.result.summary,a.replay.summary)
  const cli=JSON.parse(execFileSync(process.execPath,['packages/connect/src/cli.mjs','replay','--archive',input]))
  assert.deepEqual(cli,c)
  const client=new Client({name:'oe-studio-check',version:'1.0.0'},{versionNegotiation:{mode:'modern',pin:'2026-07-28'}})
  t.after(()=>client.close())
  await client.connect(new StdioClientTransport({command:process.execPath,args:[resolve('packages/connect/src/mcp.mjs')]}))
  const tools=(await client.listTools()).tools
  assert.equal(tools.length,27);assert.deepEqual(tools.map(t=>t.name),listTools().map(t=>t.name))
  const replay=await client.callTool({name:'replay_project',arguments:args})
  assert.deepEqual(replay.structuredContent,c)
})
