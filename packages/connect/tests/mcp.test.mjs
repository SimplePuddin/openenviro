import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import {wteProjectVectors} from '../../../tools/projects/wte_project_vectors.mjs';
import {encodeWteArchive} from '../../core/src/wteArchive.ts';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/client/stdio';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const targetPackageRoot = process.env.OE_CONNECT_PACKAGE_ROOT ? resolve(process.env.OE_CONNECT_PACKAGE_ROOT) : packageRoot;
const entry = process.env.OPENENVIRO_CONNECT_MCP_ENTRY ? resolve(process.env.OPENENVIRO_CONNECT_MCP_ENTRY) : join(targetPackageRoot, 'dist/mcp.mjs');
const moduleRoot = dirname(entry);
const { executeTool, listTools } = await import(pathToFileURL(join(moduleRoot, 'facade.mjs')).href);
const { LIMITS } = await import(pathToFileURL(join(moduleRoot, 'safety.mjs')).href);
const { MCP_LIMITS } = await import(pathToFileURL(entry).href);
const modernVersion = '2026-07-28';
const meta = { 'io.modelcontextprotocol/protocolVersion': modernVersion, 'io.modelcontextprotocol/clientCapabilities': {} };
const waste = { population: 100000, wasteRate: 0.85 };
const modelCases = JSON.parse(await readFile(new URL('../../../data/connect/model-cases.json', import.meta.url), 'utf8')).cases;

async function connect(t, era = 'modern', target = entry) {
  const env = { ...getDefaultEnvironment(),
    ...(process.env.NODE_COMPILE_CACHE ? { NODE_COMPILE_CACHE: process.env.NODE_COMPILE_CACHE } : {}), ...(process.env.NODE_OPTIONS ? { NODE_OPTIONS: process.env.NODE_OPTIONS } : {}) };
  const transport = new StdioClientTransport({ command: process.execPath, args: [target], env, stderr: 'pipe', maxBufferSize: 3 * LIMITS.outputBytes + 65536 });
  let stderr = '';
  transport.stderr.on('data', (data) => { stderr += data.toString(); });
  const client = new Client({ name: 'openenviro-official-client-test', version: '1.0.0' }, {
    versionNegotiation: { mode: era === 'modern' ? { pin: modernVersion } : 'legacy', probe: { timeoutMs: 5000 } },
  });
  t.after(async () => { await client.close(); });
  await client.connect(transport);
  return { client, transport, stderr: () => stderr };
}

function raw(t, target = entry) {
  const child = spawn(process.execPath, [target], { stdio: ['pipe', 'pipe', 'pipe'] });
  const messages = [], invalidLines = [], waiters = new Set();
  let pending = '', stderr = '', exit = null;
  const exited = new Promise((resolveExit) => child.once('exit', (code, signal) => { exit = { code, signal }; resolveExit(exit); }));
  child.stdin.on('error', () => {}); // Oversize-frame closure may race a pipe write.
  child.stderr.on('data', (data) => { stderr += data.toString(); });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    pending += chunk;
    for (;;) {
      const newline = pending.indexOf('\n');
      if (newline < 0) break;
      const line = pending.slice(0, newline); pending = pending.slice(newline + 1);
      try { messages.push(JSON.parse(line)); } catch { invalidLines.push(line); }
      for (const check of [...waiters]) check();
    }
  });
  const wait = (predicate, timeout = 5000) => new Promise((resolveWait, reject) => {
    const check = () => {
      const match = messages.find(predicate);
      if (match) { clearTimeout(timer); waiters.delete(check); resolveWait(match); }
    };
    const timer = setTimeout(() => { waiters.delete(check); reject(new Error(`MCP response timed out; stderr: ${stderr.slice(0, 500)}`)); }, timeout);
    waiters.add(check); check();
  });
  t.after(async () => {
    child.stdin.end();
    if (!exit) {
      const timer = setTimeout(() => child.kill('SIGKILL'), 2000);
      await exited; clearTimeout(timer);
    }
    assert.deepEqual(invalidLines, [], 'stdout contains only JSON-RPC lines');
    assert.equal(pending, '', 'stdout contains no unfinished diagnostic fragment');
  });
  return {
    child, messages, stderr: () => stderr, exited,
    send: (message) => child.stdin.write(JSON.stringify(message) + '\n'),
    wait,
    request: (id, method, params = {}) => { child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, _meta: meta } }) + '\n'); return wait((message) => message.id === id); },
  };
}

for (const era of ['modern', 'legacy']) {
  test(`official ${era} client discovers the exact shared catalog and read-only capabilities`, async (t) => {
    const { client, stderr } = await connect(t, era);
    assert.equal(client.getProtocolEra(), era);
    assert.equal(client.getNegotiatedProtocolVersion(), era === 'modern' ? modernVersion : '2025-11-25');
    const catalog = await client.listTools();
    assert.deepEqual(catalog.tools, listTools());
    assert.deepEqual(Object.keys(client.getServerCapabilities()).sort(), ['tools']);
    for (const tool of catalog.tools) {
      assert.deepEqual(tool.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
      assert.equal(tool.inputSchema.$schema, 'https://json-schema.org/draft/2020-12/schema');
      assert.equal(tool.outputSchema.$schema, 'https://json-schema.org/draft/2020-12/schema');
      assert.doesNotMatch(tool.name, /shell|fetch|browse|file|url/);
    }
    assert.equal(stderr(), '');
  });

  test(`official ${era} client calculation matches the facade byte-for-byte`, async (t) => {
    const { client, stderr } = await connect(t, era);
    const result = await client.callTool({ name: 'calculate_waste', arguments: waste });
    const expected = await executeTool('calculate_waste', waste);
    assert.deepEqual(result.structuredContent, expected);
    assert.deepEqual(JSON.parse(result.content[0].text), expected);
    assert.equal(result.isError, false);
    assert.equal(expected.data.values.dailyWaste, 85);
    assert.equal(stderr(), '');
  });

  test(`official ${era} client receives shared missing/invalid input envelopes`, async (t) => {
    const { client } = await connect(t, era);
    for (const [args, status] of [[{}, 'MISSING_INPUT'], [{ ...waste, wasteRate: -1 }, 'INVALID'], [{ ...waste, path: '/tmp/forbidden', url: 'https://example.invalid/' }, 'INVALID']]) {
      const result = await client.callTool({ name: 'calculate_waste', arguments: args });
      assert.equal(result.isError, true);
      assert.equal(result.structuredContent.status, status);
      assert.deepEqual(result.structuredContent, await executeTool('calculate_waste', args));
    }
    assert.equal((await client.callTool({ name: 'calculate_waste', arguments: waste })).structuredContent.status, 'READY');
  });
  test(`official ${era} client executes all three explicit water models and preserves missing inputs`, async (t) => {
    const { client } = await connect(t, era);
    for (const tool of ['calculate_water_balance', 'calculate_leachate_loads', 'screen_leachate_treatment']) {
      const fixture = modelCases.find(c => c.tool === tool);
      const result = await client.callTool({ name: tool, arguments: fixture.args });
      assert.equal(result.isError, false); assert.deepEqual(result.structuredContent, await executeTool(tool, fixture.args));
      for (const [key, value] of Object.entries(fixture.expectedSubset)) assert.ok(Math.abs(key.split('.').reduce((v,k)=>v[k], result.structuredContent.data.values) - value) < 1e-7);
      const missing = await client.callTool({ name: tool, arguments: {} });
      assert.equal(missing.isError, true); assert.equal(missing.structuredContent.status, 'MISSING_INPUT'); assert.equal(missing.structuredContent.data, null);
    }
  });
  test(`official ${era} client executes both explicit MRF models and preserves nested missing inputs`, async (t) => {
    const { client } = await connect(t, era);
    for (const tool of ['calculate_mrf', 'estimate_mrf_revenue']) {
      const fixture = modelCases.find(c => c.tool === tool);
      const result = await client.callTool({ name: tool, arguments: fixture.args });
      assert.equal(result.isError, false);assert.deepEqual(result.structuredContent, await executeTool(tool, fixture.args));
      assert.equal(result.structuredContent.data.scientificStatus, 'CONCEPTUAL_MRF');
      for (const [key,value] of Object.entries(fixture.expectedSubset)) assert.ok(Math.abs(key.split('.').reduce((v,k)=>v[k],result.structuredContent.data.values)-value)<1e-7);
      const args = structuredClone(fixture.args);if(tool==='calculate_mrf')delete args.stages[0].operatingHours;else delete args.pricing.products[0].pricePerTonne;
      const missing = await client.callTool({ name: tool, arguments: args });assert.equal(missing.isError,true);assert.equal(missing.structuredContent.status,'MISSING_INPUT');assert.equal(missing.structuredContent.data,null);
    }
  });
  test(`official ${era} client calls AD and rejects missing input`,async(t)=>{
    const {client}=await connect(t,era);const c=modelCases.find(x=>x.id==='ad-glucose');const r=await client.callTool({name:c.tool,arguments:c.args});assert.equal(r.isError,false);assert.deepEqual(r.structuredContent,await executeTool(c.tool,c.args));const missing=await client.callTool({name:c.tool,arguments:{}});assert.equal(missing.isError,true);assert.equal(missing.structuredContent.status,'MISSING_INPUT');assert.equal(missing.structuredContent.data,null);
  });
  test(`official ${era} client WtE direct and V9 archive replay use shared facade`,async(t)=>{
    const {client}=await connect(t,era);const args=JSON.parse(await readFile(new URL('../../../data/wte/carbon-synthetic.json',import.meta.url),'utf8'));
    const result=await client.callTool({name:'calculate_waste_to_energy',arguments:args});assert.equal(result.isError,false);assert.deepEqual(result.structuredContent,await executeTool('calculate_waste_to_energy',args));
    const missing=await client.callTool({name:'calculate_waste_to_energy',arguments:{}});assert.equal(missing.isError,true);assert.equal(missing.structuredContent.status,'MISSING_INPUT');assert.equal(missing.structuredContent.data,null);
    const document=wteProjectVectors().find(x=>x.id==='capacity-limited').document;const archiveBase64=Buffer.from(await encodeWteArchive(document)).toString('base64');
    const inspected=await client.callTool({name:'inspect_project',arguments:{archiveBase64}});assert.equal(inspected.isError,false);assert.deepEqual(inspected.structuredContent,await executeTool('inspect_project',{archiveBase64}));assert.equal(inspected.structuredContent.data.metadata.archiveVersion,9);
    const report=await client.callTool({name:'generate_report',arguments:{archiveBase64,format:'html',locale:'tr'}});assert.equal(report.isError,false);assert.ok(report.structuredContent.data.report.metrics.some(m=>m.id==='wte.energy.netElectricKwhPerDay'&&m.unit==='kWh/day'));assert.equal(report.structuredContent.data.metadata.scientificStatus.compliance,'NOT_MODELED');
    const exported=await client.callTool({name:'export_project',arguments:{archiveBase64}});assert.equal(exported.isError,false);assert.equal(exported.structuredContent.data.archiveBase64,archiveBase64);
  });
  test(`official ${era} client inspects all eight actual archives and exports/reports V6/V7/V8 without file IO`, async (t) => {
    const { client } = await connect(t, era);
    const stems = ['projects/synthetic-medium', 'engineering/connected-analytic', 'operations/operations-analytic', 'transport/transport-analytic', 'material/material-analytic', 'water/water-analytic', 'mrf/mrf-annual', 'ad/v8-manual'];
    for (const [index, stem] of stems.entries()) {
      const archiveBase64 = (await readFile(new URL('../../../data/'+stem+'.openenviro', import.meta.url))).toString('base64');
      const inspected = await client.callTool({name:'inspect_project',arguments:{archiveBase64}});
      assert.equal(inspected.isError,false);assert.equal(inspected.structuredContent.data.metadata.archiveVersion,index+1);assert.equal(inspected.structuredContent.data.metadata.integrity.resultStatus,'REPRODUCED');
      if(index===5){
        const exported=await client.callTool({name:'export_project',arguments:{archiveBase64}});assert.equal(exported.structuredContent.data.archiveBase64,archiveBase64);
        const report=await client.callTool({name:'generate_report',arguments:{archiveBase64,format:'html',locale:'tr'}});assert.equal(report.isError,false);assert.ok(report.structuredContent.data.html.includes("default-src 'none'"));assert.ok(report.structuredContent.data.report.metrics.some(m=>m.id==='water.hydrology.collectedM3'&&m.unit==='m3'));
      }
      if(index===6){
        const exported=await client.callTool({name:'export_project',arguments:{archiveBase64}});assert.equal(exported.structuredContent.data.archiveBase64,archiveBase64);
        const report=await client.callTool({name:'generate_report',arguments:{archiveBase64,format:'html',locale:'de'}});assert.equal(report.isError,false);assert.ok(report.structuredContent.data.html.includes("default-src 'none'"));assert.ok(report.structuredContent.data.report.metrics.some(m=>m.id==='mrf.annual.alternativeLandfill'&&m.unit==='tonnes over city schedule'));
        assert.equal(report.structuredContent.data.metadata.scientificStatus.mrf,'CONCEPTUAL_MRF');
      }
      if(index===7){
        const exported=await client.callTool({name:'export_project',arguments:{archiveBase64}});assert.equal(exported.isError,false);assert.deepEqual(exported.structuredContent,await executeTool('export_project',{archiveBase64}));const reopened=await client.callTool({name:'inspect_project',arguments:{archiveBase64:exported.structuredContent.data.archiveBase64}});assert.equal(reopened.isError,false);assert.equal(reopened.structuredContent.data.metadata.integrity.resultStatus,'REPRODUCED');assert.deepEqual(reopened.structuredContent.data.project,inspected.structuredContent.data.project);
        const report=await client.callTool({name:'generate_report',arguments:{archiveBase64,format:'html',locale:'tr'}});assert.equal(report.isError,false);assert.ok(report.structuredContent.data.report.metrics.some(m=>m.id==='ad.gas.methaneNm3PerDay'&&m.unit==='Nm3 CH4/day'));assert.equal(report.structuredContent.data.metadata.scientificStatus.annualAd,'NOT_MODELED');
      }
    }
  });
}

test('official client preserves declared provenance and Turkish/German presentation', async (t) => {
  const { client } = await connect(t);
  for (const locale of ['tr', 'de']) {
    const args = { ...waste, locale, sourceDeclarations: [{ field: 'wasteRate', kind: 'assumed', citation: 'Deliberate local test assumption' }] };
    const result = await client.callTool({ name: 'calculate_waste', arguments: args });
    assert.deepEqual(result.structuredContent, await executeTool('calculate_waste', args));
    assert.equal(result.structuredContent.locale, locale);
    assert.equal(result.structuredContent.provenance.verification, 'USER_SUPPLIED_UNVERIFIED');
    assert.deepEqual(result.structuredContent.provenance.declarations, args.sourceDeclarations);
  }
});

test('unknown tools are protocol errors; non-JSON-RPC diagnostics stay off stdout', async (t) => {
  const wire = raw(t);
  const result = await wire.request(1, 'tools/call', { name: 'run_shell', arguments: { command: 'echo forbidden' } });
  assert.equal(result.error.code, -32602);
  assert.equal((await wire.request(2, 'tools/list')).result.tools.length, listTools().length);
});

test('modern discover and version rejection use the current official protocol', async (t) => {
  const wire = raw(t);
  wire.send({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } } });
  const rejected = await wire.wait((message) => message.id === 1);
  assert.equal(rejected.error.code, -32022);
  assert.ok(rejected.error.data.supported.includes(modernVersion));
  const discovered = await wire.request(2, 'server/discover');
  assert.ok(discovered.result.supportedVersions.includes(modernVersion));
  assert.deepEqual(Object.keys(discovered.result.capabilities).sort(), ['tools']);
  const catalog = await wire.request(3, 'tools/list');
  assert.equal(catalog.result.resultType, 'complete');
});

test('invalid method and malformed tool params fail without harming a subsequent request', async (t) => {
  const wire = raw(t);
  assert.equal((await wire.request(1, 'files/read', { path: '/tmp/forbidden' })).error.code, -32601);
  assert.equal((await wire.request(2, 'tools/call', { name: 'calculate_waste', arguments: [] })).error.code, -32602);
  wire.child.stdin.write('{broken JSON}\n');
  assert.equal((await wire.request(3, 'tools/list')).result.tools.length, listTools().length);
});

test('oversize unterminated input closes the bounded stdio transport', async (t) => {
  const wire = raw(t);
  await wire.request(1, 'server/discover');
  wire.child.stdin.write(' '.repeat(MCP_LIMITS.frameBytes + 1));
  const outcome = await Promise.race([wire.exited, new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Oversize transport did not close')), 5000); timer.unref(); })]);
  assert.equal(outcome.signal, null);
  assert.match(wire.stderr(), /OpenEnviro MCP/);
});

test('an opening request flood closes the bounded SDK queue', async (t) => {
  const wire = raw(t);
  const flood = Array.from({ length: MCP_LIMITS.outstandingRequests + 1 }, (_, id) => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/list', params: { _meta: meta } })).join('\n') + '\n';
  wire.child.stdin.write(flood);
  const outcome = await Promise.race([wire.exited, new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Bounded request queue did not close')), 5000); timer.unref(); })]);
  assert.equal(outcome.signal, null);
  assert.match(wire.stderr(), /OpenEnviro MCP/);
});

test('EOF closes an idle MCP process cleanly', async (t) => {
  const wire = raw(t);
  await wire.request(1, 'tools/list');
  wire.child.stdin.end();
  const result = await wire.exited;
  assert.deepEqual(result, { code: 0, signal: null });
});

const fixtureFacade = `
import {writeFileSync} from 'node:fs';
import {LIMITS} from './safety.mjs';
const schema={type:'object',properties:{schemaVersion:{const:'openenviro-tool-result-v1'},tool:{type:'string'},status:{enum:['READY','ERROR']},data:{type:'object'}},required:['schemaVersion','tool','status','data'],additionalProperties:false};
export function listTools(){return ['fixture_fast','fixture_slow','fixture_output','fixture_crash','fixture_log','fixture_network_guard'].map(name=>({name,description:'Controlled test fixture',inputSchema:{type:'object',additionalProperties:false},outputSchema:schema,annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}}));}
export function failureResult(name,code){return {schemaVersion:'openenviro-tool-result-v1',tool:name,status:'ERROR',data:{code}};}
export async function executeTool(name,args){
 if(name==='fixture_slow'){
   if(args?.mark===true)writeFileSync(new URL('./busy',import.meta.url),'entered',{flag:'wx'});
   while(true){}
 }
 if(name==='fixture_crash')throw new Error('PRIVATE_EXCEPTION_MUST_NOT_LEAK');
 if(name==='fixture_log'){console.log('NOT_PROTOCOL_STDOUT');console.error('NOT_PROTOCOL_STDERR');}
 return {schemaVersion:'openenviro-tool-result-v1',tool:name,status:'READY',data:name==='fixture_output'?{text:'x'.repeat(LIMITS.outputBytes)}:name==='fixture_network_guard'?{fetchName:globalThis.fetch.name}:{value:42}};
}
`;

async function fixture(t) {
  const folder = await mkdtemp(join(packageRoot, 'mcp-fixture-'));
  t.after(async () => { await rm(folder, { recursive: true, force: true }); });
  await Promise.all(['mcp.mjs', 'mcp-worker.mjs', 'execution.mjs', 'safety.mjs', 'identity.mjs'].map((file) => copyFile(join(moduleRoot, file), join(folder, file))));
  await writeFile(join(folder, 'facade.mjs'), fixtureFacade);
  return { entry: join(folder, 'mcp.mjs'), execution: await import(pathToFileURL(join(folder, 'execution.mjs')).href) };
}

test('fixed worker deadline terminates a synchronous infinite calculation and releases its slot', async (t) => {
  const { execution } = await fixture(t);
  await assert.rejects(execution.runToolBounded('fixture_slow', {}, { timeoutMs: 150 }), { code: 'TIMEOUT' });
  assert.equal((await execution.runToolBounded('fixture_fast', {})).data.value, 42);
});

test('fixed worker cancellation terminates synchronous work and permits two new calls', async (t) => {
  const { execution } = await fixture(t);
  const controller = new AbortController();
  const pending = execution.runToolBounded('fixture_slow', {}, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { code: 'CANCELLED' });
  const completed = await Promise.all([execution.runToolBounded('fixture_fast', {}), execution.runToolBounded('fixture_fast', {})]);
  assert.equal(completed.length, 2);
});

test('fixed worker rejects pre-aborted work and a third concurrent calculation', async (t) => {
  const { execution } = await fixture(t);
  const cancelled = AbortSignal.abort();
  await assert.rejects(execution.runToolBounded('fixture_fast', {}, { signal: cancelled }), { code: 'CANCELLED' });
  const first = new AbortController(), second = new AbortController();
  const pending = [execution.runToolBounded('fixture_slow', {}, { signal: first.signal }), execution.runToolBounded('fixture_slow', {}, { signal: second.signal })];
  const completion = Promise.allSettled(pending);
  await assert.rejects(execution.runToolBounded('fixture_fast', {}), { code: 'CONCURRENCY_LIMIT' });
  first.abort(); second.abort();
  assert.ok((await completion).every((value) => value.status === 'rejected' && value.reason.code === 'CANCELLED'));
});

test('shared input bounds reject nonfinite, depth, size and unsafe property values', async (t) => {
  const { execution } = await fixture(t);
  await assert.rejects(execution.runToolBounded('fixture_fast', { value: NaN }), { code: 'INPUT_INVALID' });
  await assert.rejects(execution.runToolBounded('fixture_fast', JSON.parse('{"__proto__":{}}')), { code: 'INPUT_INVALID' });
  let deep = {}; for (let count = 0; count < LIMITS.depth + 1; count++) deep = { child: deep };
  await assert.rejects(execution.runToolBounded('fixture_fast', deep), { code: 'INPUT_LIMIT' });
  await assert.rejects(execution.runToolBounded('fixture_fast', { text: 'x'.repeat(LIMITS.inputBytes) }), { code: 'INPUT_LIMIT' });
});

test('worker output limits and exceptions are bounded, generic errors without private details', async (t) => {
  const { execution } = await fixture(t);
  await assert.rejects(execution.runToolBounded('fixture_output', {}), { code: 'OUTPUT_LIMIT' });
  await assert.rejects(execution.runToolBounded('fixture_crash', {}), (error) => error.code === 'WORKER_FAILURE' && !error.message.includes('PRIVATE_EXCEPTION'));
});

test('accidental worker logs cannot corrupt MCP stdout or expose worker stderr', async (t) => {
  const controlled = await fixture(t);
  const { client, stderr } = await connect(t, 'modern', controlled.entry);
  const result = await client.callTool({ name: 'fixture_log', arguments: {} });
  assert.equal(result.structuredContent.data.value, 42);
  assert.equal(stderr(), '');
});

test('verification network barrier reaches the official-client subprocess and its worker', async (t) => {
  const controlled = await fixture(t);
  const { client } = await connect(t, 'modern', controlled.entry);
  const result = await client.callTool({ name: 'fixture_network_guard', arguments: {} });
  assert.equal(result.structuredContent.data.fetchName, globalThis.fetch.name);
  if (process.env.NODE_OPTIONS?.includes('deny_net.mjs')) assert.equal(result.structuredContent.data.fetchName, 'blocked');
});

test('MCP returns shared error envelopes for output limits and private worker exceptions', async (t) => {
  const controlled = await fixture(t);
  const { client, stderr } = await connect(t, 'modern', controlled.entry);
  for (const [name, code] of [['fixture_output', 'OUTPUT_LIMIT'], ['fixture_crash', 'WORKER_FAILURE']]) {
    const result = await client.callTool({ name, arguments: {} });
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.status, 'ERROR');
    assert.equal(result.structuredContent.data.code, code);
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_EXCEPTION/);
  }
  assert.equal(stderr(), '');
});

test('MCP default deadline returns an error envelope and releases the blocked worker', async (t) => {
  const controlled = await fixture(t);
  const { client } = await connect(t, 'modern', controlled.entry);
  const result = await client.callTool({ name: 'fixture_slow', arguments: {} }, { timeout: LIMITS.timeoutMs + 5000 });
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.data.code, 'TIMEOUT');
  assert.equal((await client.callTool({ name: 'fixture_fast', arguments: {} })).structuredContent.data.value, 42);
});

test('official client cancellation reaches the running synchronous worker', async (t) => {
  const controlled = await fixture(t);
  const { client } = await connect(t, 'modern', controlled.entry);
  const controller = new AbortController();
  const pending = client.callTool({ name: 'fixture_slow', arguments: {} }, { signal: controller.signal });
  const timer = setTimeout(() => controller.abort(), 150);
  await assert.rejects(pending);
  clearTimeout(timer);
  await client.listTools();
  const completed = await Promise.all([client.callTool({ name: 'fixture_fast', arguments: {} }), client.callTool({ name: 'fixture_fast', arguments: {} })]);
  assert.ok(completed.every((result) => result.structuredContent.data.value === 42));
});

test('EOF terminates an in-flight synchronous worker promptly without a late response', async (t) => {
  // Keep the original immediate EOF race. Also establish that the synchronous
  // loop is actually running before closing the pipe in a second fresh process.
  for (const mark of [false, true]) {
    const controlled = await fixture(t);
    const wire = raw(t, controlled.entry);
    const closed = new Promise(resolve => wire.child.once('close', resolve));
    await wire.request(1, 'tools/list');
    wire.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'fixture_slow', arguments: mark ? { mark } : {}, _meta: meta } });
    if (mark) {
      const deadline = performance.now() + 3000;
      for (;;) {
        const value = await readFile(join(dirname(controlled.entry), 'busy'), 'utf8')
          .catch(error => { if (error.code !== 'ENOENT') throw error; return ''; });
        if (value === 'entered') break;
        assert.ok(performance.now() < deadline, 'The controlled worker failed to start');
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }
    wire.child.stdin.end();
    let timer;
    try {
      const [result] = await Promise.race([
        Promise.all([wire.exited, closed]),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('EOF did not terminate worker during ' + (mark ? 'execution' : 'dispatch'))), 3000);
          timer.unref();
        }),
      ]);
      assert.deepEqual(result, { code: 0, signal: null });
      assert.ok(!wire.messages.some(message => message.id === 2));
    } finally { clearTimeout(timer); }
  }
});

test('packaged dependency versions and protocol pin match the tested runtime', async () => {
  const metadata = JSON.parse(await readFile(join(moduleRoot, '..', 'package.json'), 'utf8'));
  assert.equal(metadata.name, '@simplepuddin/openenviro-connect');
  assert.equal(metadata.private, true);
  assert.equal(metadata.dependencies['@modelcontextprotocol/server'], '2.5.0');
  assert.equal(metadata.dependencies.ajv, '8.18.0');
  assert.ok(metadata.bundleDependencies.includes('@modelcontextprotocol/server'));
  assert.ok(metadata.bundleDependencies.includes('ajv'));
});

for(const era of ['modern','legacy'])test(`official ${era} client routes declared thermal outputs without changing a project`,async t=>{const {client}=await connect(t,era);const vector=JSON.parse(await readFile(new URL('../../../docs/models/thermal-reference-vectors.json',import.meta.url),'utf8')).vectors.find(v=>v.operation==='gasification');const first=await client.callTool({name:'calculate_gasification',arguments:vector.input});assert.equal(first.isError,false);assert.deepEqual(first.structuredContent,await executeTool('calculate_gasification',vector.input));const d=first.structuredContent.data;const destinations={bypass:'storage',...Object.fromEntries(Object.keys(d.values.products).map(k=>[k,'terminal-'+k]))};const args={recordText:d.recordText,destinations};const routed=await client.callTool({name:'route_thermal_facility',arguments:args});assert.equal(routed.isError,false);assert.deepEqual(routed.structuredContent,await executeTool('route_thermal_facility',args));const network=routed.structuredContent.data.values.network;const verified=await client.callTool({name:'validate_facility_network',arguments:{network}});assert.equal(verified.isError,false);assert.deepEqual(verified.structuredContent.data.values,routed.structuredContent.data.values.ledger);const invalid=await client.callTool({name:'route_thermal_facility',arguments:{...args,destinations:{bypass:'storage'}}});assert.equal(invalid.isError,true);assert.equal(invalid.structuredContent.data,null);});

for(const era of ['modern','legacy'])test(`official ${era} client screens a city thermal alternative without implicit disposal credit`,async t=>{
 const {client}=await connect(t,era);const project=JSON.parse(await readFile(new URL('../../../data/projects/synthetic-medium.json',import.meta.url),'utf8'));
 const baseline=await client.callTool({name:'screen_city_thermal_alternative',arguments:{project,alternative:null}});assert.equal(baseline.isError,false);assert.ok(baseline.structuredContent.data.values.baseline.landfillKgPerDay>1000);assert.equal(baseline.structuredContent.data.values.alternative,null);
 const vector=JSON.parse(await readFile(new URL('../../../docs/models/thermal-reference-vectors.json',import.meta.url),'utf8')).vectors[0];const first=await client.callTool({name:'calculate_pyrolysis',arguments:vector.input});assert.equal(first.isError,false);
 const args={project,alternative:{recordText:first.structuredContent.data.recordText,destinations:{bypass:'landfill',...Object.fromEntries(Object.keys(first.structuredContent.data.values.products).map(k=>[k,'other']))},residualDestination:'landfill',terminalDispositions:[{id:'landfill',disposition:'DISPOSAL'},{id:'other',disposition:'UNRESOLVED'}]}};
 const routed=await client.callTool({name:'screen_city_thermal_alternative',arguments:args});assert.equal(routed.isError,false);assert.deepEqual(routed.structuredContent,await executeTool('screen_city_thermal_alternative',args));assert.equal(routed.structuredContent.data.values.alternative.baselineMinusDeclaredDisposalKgPerDay,null);
 const ledger=await client.callTool({name:'validate_facility_network',arguments:{network:routed.structuredContent.data.values.alternative.network}});assert.equal(ledger.isError,false);assert.deepEqual(ledger.structuredContent.data.values,routed.structuredContent.data.values.alternative.ledger);
 const invalid=await client.callTool({name:'screen_city_thermal_alternative',arguments:{...args,alternative:{...args.alternative,terminalDispositions:[]}}});assert.equal(invalid.isError,true);assert.equal(invalid.structuredContent.data,null);
});

for(const era of ['modern','legacy'])test(`official ${era} client replays project-bound material routing and rejects unsafe or missing inputs`,async t=>{
 const {client}=await connect(t,era);const archiveBase64=(await readFile(new URL('../../../data/material/material-analytic.openenviro',import.meta.url))).toString('base64');const planBase64=(await readFile(new URL('../../../data/material/routing-analytic.plan.json',import.meta.url))).toString('base64');
 const inspected=await client.callTool({name:'inspect_material_routing',arguments:{archiveBase64}});assert.equal(inspected.isError,false);assert.deepEqual(inspected.structuredContent,await executeTool('inspect_material_routing',{archiveBase64}));assert.equal(inspected.structuredContent.data.status,'PLAN_REQUIRED');assert.deepEqual(inspected.structuredContent.data.planTemplate.destinations,[]);
 const args={archiveBase64,planBase64,locale:'tr'};const routed=await client.callTool({name:'preview_material_routing',arguments:args});assert.equal(routed.isError,false);assert.deepEqual(routed.structuredContent,await executeTool('preview_material_routing',args));assert.equal(routed.structuredContent.data.closure.unresolvedWetMass,10);assert.equal(routed.structuredContent.data.application,'NOT_APPLIED');
 for(const bad of [{archiveBase64},{...args,path:'/tmp/private.json'},{...args,planBase64:'AB=='}]){const r=await client.callTool({name:'preview_material_routing',arguments:bad});assert.equal(r.isError,true);assert.equal(r.structuredContent.data,null);assert.deepEqual(r.structuredContent,await executeTool('preview_material_routing',bad));}
});

for(const era of ['modern','legacy'])test(`official ${era} client verifies actual browser decision and compares explicit alternatives`,async t=>{
 const {client}=await connect(t,era);const archiveBase64=(await readFile(new URL('../../../data/material/material-analytic.openenviro',import.meta.url))).toString('base64');const raw=await readFile(new URL('../../../data/material/routing-analytic.decision.json',import.meta.url));const decisionBase64=raw.toString('base64'),record=JSON.parse(raw.toString('utf8'));const args={archiveBase64,decisionBase64};
 const replay=await client.callTool({name:'replay_material_decision',arguments:args});assert.equal(replay.isError,false);assert.deepEqual(replay.structuredContent,await executeTool('replay_material_decision',args));assert.deepEqual(replay.structuredContent.data.record,record);assert.equal(replay.structuredContent.data.verification,'REPLAY_MATCH');
 const c={archiveBase64,referencePlan:record.reference.plan,alternativePlan:record.alternative.plan};const comparison=await client.callTool({name:'compare_material_routing',arguments:c});assert.equal(comparison.isError,false);assert.deepEqual(comparison.structuredContent,await executeTool('compare_material_routing',c));assert.deepEqual(comparison.structuredContent.data.boundaries.map(b=>b.delta.wetMass),[-65,75,0,-10]);
 const tampered=structuredClone(record);tampered.boundaries[0].delta.wetMass=7;for(const invalid of [{archiveBase64},{...args,path:'/tmp/private.json'},{archiveBase64,decisionBase64:Buffer.from(JSON.stringify(tampered)).toString('base64')}]){const r=await client.callTool({name:'replay_material_decision',arguments:invalid});assert.equal(r.isError,true);assert.equal(r.structuredContent.data,null);assert.deepEqual(r.structuredContent,await executeTool('replay_material_decision',invalid));}
});
