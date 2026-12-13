#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { realpathSync } from 'node:fs';
import { Server, ProtocolError, ProtocolErrorCode } from '@modelcontextprotocol/server';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import { serveStdio, StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { failureResult, listTools } from './facade.mjs';
import { PACKAGE_VERSION } from './identity.mjs';
import { BoundedExecutionError, EXECUTION_LIMITS, closeToolWorkers, runToolBounded, serializeBoundedJson } from './execution.mjs';

export const MCP_LIMITS = Object.freeze({
  frameBytes: EXECUTION_LIMITS.argumentBytes + 65_536,
  outstandingRequests: 32,
  messagesPerTurn: 128,
});

export function createMcpServer() {
  const tools = listTools();
  const registry = new Map(tools.map((tool) => [tool.name, tool]));
  const validator = new AjvJsonSchemaValidator();
  // Resolve only after registry lookup. Cache validators, never results.
  const outputs = new Map();
  const server = new Server({ name: 'openenviro-connect', version: PACKAGE_VERSION }, {
    capabilities: { tools: { listChanged: false } },
    instructions: 'Local, read-only OpenEnviro calculations. Supply explicit inputs and units. No network, filesystem, shell, optimization or unimplemented engineering tools are exposed. Inspect status, issues, warnings, provenance and model in every result.',
  });
  server.setRequestHandler('tools/list', (request) => {
    if (request.params?.cursor !== undefined) throw new ProtocolError(ProtocolErrorCode.InvalidParams, 'This fixed tool catalog does not use cursors.');
    return { tools };
  });
  server.setRequestHandler('tools/call', async (request, context) => {
    const { name, arguments: args = {} } = request.params;
    const tool = registry.get(name);
    if (!tool) throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Unknown OpenEnviro tool: ${name}`);
    const completed = (result) => {
      if (!outputs.has(name)) outputs.set(name, validator.getValidator(tool.outputSchema));
      if (!outputs.get(name)(result).valid) throw new ProtocolError(ProtocolErrorCode.InternalError, 'The calculation returned an invalid output envelope.');
      const text = serializeBoundedJson(result, EXECUTION_LIMITS.resultBytes, 'OUTPUT');
      return server.projectCallToolResult({ content: [{ type: 'text', text }], structuredContent: result, isError: result.status !== 'READY' }, tool.outputSchema);
    };
    try {
      // The facade validates the advertised input schema and returns its shared
      // MISSING_INPUT/INVALID envelope. Protocol syntax remains SDK-validated.
      const result = await runToolBounded(name, args, { signal: context.mcpReq.signal });
      return completed(result);
    } catch (error) {
      if (error instanceof ProtocolError) throw error;
      if (error instanceof BoundedExecutionError) {
        return completed(failureResult(name, error.code, args?.locale));
      }
      throw new ProtocolError(ProtocolErrorCode.InternalError, 'The local calculation could not complete.');
    }
  });
  return server;
}

export function startMcpStdio() {
  class OwnedStdioTransport extends StdioServerTransport {
    pendingRequests = new Set();
    messagesThisTurn = 0;
    budgetReset = null;
    ended = false;
    async start() {
      const deliver = this.onmessage;
      this.onmessage = (message) => {
        if (this.ended) return;
        if (!this.budgetReset) this.budgetReset = setImmediate(() => { this.messagesThisTurn = 0; this.budgetReset = null; });
        const request = Object.hasOwn(message, 'id') && typeof message.method === 'string';
        if (++this.messagesThisTurn > MCP_LIMITS.messagesPerTurn || (request && (this.pendingRequests.size >= MCP_LIMITS.outstandingRequests || this.pendingRequests.has(message.id)))) {
          this.onerror?.(new Error('The bounded local MCP request queue is full or a request id was reused.'));
          void this.close();
          return;
        }
        if (request) this.pendingRequests.add(message.id);
        if (message.method === 'notifications/cancelled') this.pendingRequests.delete(message.params?.requestId);
        deliver?.(message);
      };
      await super.start();
    }
    async send(message) {
      if (Object.hasOwn(message, 'result') || Object.hasOwn(message, 'error')) this.pendingRequests.delete(message.id);
      await super.send(message);
    }
    async close() {
      this.ended = true;
      if (this.budgetReset) clearImmediate(this.budgetReset);
      this.budgetReset = null;
      this.pendingRequests.clear();
      await super.close();
      // This executable owns stdin. Release the pipe after overflow/EOF as well
      // as explicit shutdown; a paused pipe can otherwise keep the process alive.
      process.stdin.destroy();
      await closeToolWorkers();
    }
  }
  const transport = new OwnedStdioTransport(process.stdin, process.stdout, { maxBufferSize: MCP_LIMITS.frameBytes });
  const handle = serveStdio(createMcpServer, {
    transport,
    legacy: 'serve',
    maxSubscriptions: 0,
    onerror: () => { process.stderr.write('OpenEnviro MCP: invalid transport message or closed connection.\n'); },
  });
  const shutdown = () => { void handle.close().finally(closeToolWorkers); };
  process.stdin.once('end', shutdown);
  process.stdin.once('close', shutdown);
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  return handle;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) startMcpStdio();
