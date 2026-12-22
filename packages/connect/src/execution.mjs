import { Worker } from 'node:worker_threads';
import { checkedJson, LIMITS } from './safety.mjs';

export const EXECUTION_LIMITS = Object.freeze({
  argumentBytes: LIMITS.inputBytes,
  resultBytes: LIMITS.outputBytes,
  jsonDepth: LIMITS.depth,
  jsonNodes: LIMITS.nodes,
  concurrent: 2,
  timeoutMs: LIMITS.timeoutMs,
  maximumTimeoutMs: 30_000,
});

export class BoundedExecutionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BoundedExecutionError';
    this.code = code;
  }
}

/** Use the facade's one JSON boundary and the same byte/shape limits. */
export function serializeBoundedJson(value, maxBytes, prefix = 'INPUT') {
  try { return JSON.stringify(checkedJson(value, { maxBytes })); }
  catch (error) {
    const limited = ['INPUT_LIMIT', 'OUTPUT_LIMIT'].includes(error?.code);
    throw new BoundedExecutionError(`${prefix}_${limited ? 'LIMIT' : 'INVALID'}`, limited ? 'JSON exceeds the published size or structure limit.' : 'Value is not valid finite JSON.');
  }
}

// One cancellation path owns each timeout, worker termination and slot.
const active = new Map();

/** Run only the package's fixed facade worker. No caller-supplied module, path or command. */
export async function runToolBounded(name, args, { signal, timeoutMs = EXECUTION_LIMITS.timeoutMs } = {}) {
  if (signal?.aborted) throw new BoundedExecutionError('CANCELLED', 'The calculation was cancelled.');
  if (typeof name !== 'string' || name.length > 128) throw new BoundedExecutionError('INPUT_INVALID', 'A tool name of at most 128 characters is required.');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > EXECUTION_LIMITS.maximumTimeoutMs) {
    throw new BoundedExecutionError('INPUT_INVALID', `Timeout must be an integer between 1 and ${EXECUTION_LIMITS.maximumTimeoutMs} ms.`);
  }
  const argsJson = serializeBoundedJson(args, EXECUTION_LIMITS.argumentBytes);
  if (active.size >= EXECUTION_LIMITS.concurrent) throw new BoundedExecutionError('CONCURRENCY_LIMIT', 'Two calculations are already running. Retry after one finishes.');

  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./mcp-worker.mjs', import.meta.url), {
      workerData: { name, argsJson },
      stdout: true,
      stderr: true,
      resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
    });
    // Capture both streams: accidental dependency logging must never enter MCP stdout.
    worker.stdout.resume();
    worker.stderr.resume();
    let settlement;
    const finish = (error, value) => {
      if (settlement) return settlement;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      settlement = Promise.resolve().then(async () => {
        try { await worker.terminate(); } catch { /* Preserve the primary result/error. */ }
        active.delete(worker);
        if (error) reject(error);
        else resolve(value);
      });
      return settlement;
    };
    const onAbort = () => finish(new BoundedExecutionError('CANCELLED', 'The calculation was cancelled.'));
    active.set(worker, onAbort);
    const timer = setTimeout(() => { void finish(new BoundedExecutionError('TIMEOUT', `Calculation exceeded ${timeoutMs} ms.`)); }, timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
    worker.once('message', (packet) => {
      if (packet?.ok === true && typeof packet.json === 'string' && Buffer.byteLength(packet.json) <= EXECUTION_LIMITS.resultBytes) {
        try { void finish(null, JSON.parse(packet.json)); }
        catch { void finish(new BoundedExecutionError('WORKER_FAILURE', 'The calculation returned invalid JSON.')); }
      } else {
        const codes = new Set(['OUTPUT_LIMIT', 'OUTPUT_INVALID']);
        const code = codes.has(packet?.code) ? packet.code : 'WORKER_FAILURE';
        void finish(new BoundedExecutionError(code, code === 'WORKER_FAILURE' ? 'The calculation worker failed.' : 'The calculation result exceeded the JSON output contract.'));
      }
    });
    worker.once('error', () => { void finish(new BoundedExecutionError('WORKER_FAILURE', 'The calculation worker failed.')); });
    worker.once('exit', () => {
      if (!settlement) void finish(new BoundedExecutionError('WORKER_FAILURE', 'The calculation worker exited without a result.'));
    });
  });
}

/** Called on transport close/EOF and process termination. */
export async function closeToolWorkers() {
  await Promise.allSettled([...active.values()].map((cancel) => cancel()));
}
