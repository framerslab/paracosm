/**
 * A stand-in for Ollama on this machine, for tests that run the real
 * compiler and the real turn loop on a local model with no network.
 *
 * `startStubOllama` listens on a free loopback port and answers the routes
 * AgentOS's Ollama provider calls (src: @framers/agentos
 * core/llm/providers/implementations/OllamaProvider.js):
 *
 * - `GET /`, the provider's check that Ollama is running;
 * - `GET /api/tags`, the models pulled onto the machine;
 * - `POST /api/show`, one model's details;
 * - `POST /api/chat`, a chat call, whole or streamed as Ollama streams it
 *   (one JSON object a line, the last with `done: true`), with the text the
 *   reply function writes for it.
 *
 * A chat call for a model the machine does not hold gets Ollama's own 404,
 * `model "<name>" not found, try pulling it first`. Every request is
 * recorded, in the order received, with what the stub sent back.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readWireMessages, type StubRequest } from './stub-openai-transport.js';

/** A request the stub received, with what it sent back. */
export interface OllamaExchange extends StubRequest {
  method: string;
  /** True when the chat call asked for a stream. */
  stream: boolean;
  status: number;
  /** The text a chat call was sent; a short note for any other route. */
  reply: string;
  /** The port the request came from: its socket's own port in the process that sent it. */
  fromPort: number;
}

/** Writes the reply text for one chat call. */
export type OllamaReply = (request: StubRequest) => string;

/** A running stub. */
export interface StubOllama {
  /** `http://127.0.0.1:<port>`, the value for `baseUrl` or `OLLAMA_BASE_URL`. */
  url: string;
  port: number;
  /** Every request received, in order. */
  seen: OllamaExchange[];
  /** Stops listening and ends open connections. */
  close: () => Promise<void>;
}

/** True when `models` holds `name`, read as Ollama reads a tag: `llama3.2` is `llama3.2:latest`. */
export function holdsModel(models: readonly string[], name: string): boolean {
  const bare = name.endsWith(':latest') ? name.slice(0, -':latest'.length) : name;
  return models.some(model => model === name || model === bare || model === `${bare}:latest`);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk as Buffer));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** The details Ollama lists for a pulled model; the family gives AgentOS a 32k context window. */
const DETAILS = { format: 'gguf', family: 'qwen2.5', families: ['qwen2.5'], parameter_size: '7B', quantization_level: 'Q4_K_M' };

/**
 * Start the stub with the models `models` names pulled, answering each chat
 * call with the text `reply` writes for it.
 */
export async function startStubOllama(options: {
  models: readonly string[];
  reply: OllamaReply;
  /** Waited for before a chat call is answered, so a test can hold one open; a promise that never settles holds it until the caller hangs up. */
  beforeReply?: (request: OllamaExchange) => Promise<void> | void;
}): Promise<StubOllama> {
  const seen: OllamaExchange[] = [];
  const server = createServer(async (req, res) => {
    const raw = await readBody(req);
    let body: Record<string, unknown> = {};
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
    } catch {
      // A body that is not JSON is read as none.
    }
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    const model = typeof body.model === 'string' ? body.model : typeof body.name === 'string' ? body.name : '';
    const exchange: OllamaExchange = {
      url: `http://127.0.0.1${req.url ?? '/'}`,
      path,
      method: req.method ?? 'GET',
      model,
      ...readWireMessages(body),
      body,
      stream: body.stream === true,
      status: 0,
      reply: '',
      fromPort: req.socket.remotePort ?? 0,
    };
    seen.push(exchange);
    const answer = (status: number, note: string, payload: unknown) => {
      exchange.status = status;
      exchange.reply = note;
      sendJson(res, status, payload);
    };

    if (req.method === 'GET' && (path === '/' || path === '')) {
      exchange.status = 200;
      exchange.reply = 'Ollama is running';
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('Ollama is running');
      return;
    }
    if (req.method === 'GET' && path === '/api/version') {
      answer(200, 'the version', { version: '0.13.0' });
      return;
    }
    if (req.method === 'GET' && path === '/api/tags') {
      answer(200, 'the model list', {
        models: options.models.map(name => ({
          name, model: name, modified_at: '2026-12-01T00:00:00Z', size: 4_700_000_000, digest: 'stub', details: DETAILS,
        })),
      });
      return;
    }
    if (req.method === 'POST' && path === '/api/show') {
      if (!holdsModel(options.models, model)) {
        answer(404, 'no such model', { error: `model '${model}' not found` });
        return;
      }
      answer(200, 'the model details', { details: DETAILS, model_info: { 'general.architecture': 'qwen2', 'qwen2.context_length': 32768 }, capabilities: ['completion', 'tools'] });
      return;
    }
    if (req.method === 'POST' && path === '/api/chat') {
      if (!holdsModel(options.models, model)) {
        answer(404, 'model not pulled', { error: `model "${model}" not found, try pulling it first` });
        return;
      }
      await options.beforeReply?.(exchange);
      let text: string;
      try {
        text = options.reply(exchange);
      } catch (err) {
        answer(500, `the reply function threw: ${err instanceof Error ? err.message : String(err)}`, { error: 'stub reply failed' });
        return;
      }
      exchange.status = 200;
      exchange.reply = text;
      const head = { model, created_at: '2026-12-14T00:00:00Z' };
      const usage = { prompt_eval_count: 12, eval_count: 8, total_duration: 1, load_duration: 1, eval_duration: 1 };
      if (exchange.stream) {
        res.writeHead(200, { 'content-type': 'application/x-ndjson' });
        res.write(`${JSON.stringify({ ...head, message: { role: 'assistant', content: text }, done: false })}\n`);
        res.end(`${JSON.stringify({ ...head, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', ...usage })}\n`);
        return;
      }
      sendJson(res, 200, { ...head, message: { role: 'assistant', content: text }, done: true, done_reason: 'stop', ...usage });
      return;
    }
    answer(404, `the stub serves no ${req.method} ${path}`, { error: `the stub serves no ${req.method} ${path}` });
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    seen,
    close: () => new Promise<void>(resolve => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    }),
  };
}

/** The record as lines a failed test prints: each request's method, path, model and reply. */
export function describeOllamaExchanges(seen: readonly OllamaExchange[]): string {
  return seen
    .map((e, i) => `${i + 1}. ${e.status} ${e.method} ${e.path}${e.model ? ` (${e.model})` : ''} :: ${(e.system || e.lastUser).slice(0, 160).replace(/\s+/g, ' ')} => ${e.reply.slice(0, 160).replace(/\s+/g, ' ')}`)
    .join('\n');
}
