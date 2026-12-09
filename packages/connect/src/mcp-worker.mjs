import { parentPort, workerData } from 'node:worker_threads';
import { executeTool } from './facade.mjs';
import { EXECUTION_LIMITS, serializeBoundedJson } from './execution.mjs';

// The worker entry and facade import are fixed package files. Requests contain JSON only.
try {
  const result = await executeTool(workerData.name, JSON.parse(workerData.argsJson));
  const json = serializeBoundedJson(result, EXECUTION_LIMITS.resultBytes, 'OUTPUT');
  parentPort.postMessage({ ok: true, json });
} catch (error) {
  parentPort.postMessage({ ok: false, code: typeof error?.code === 'string' ? error.code : 'WORKER_FAILURE' });
}
