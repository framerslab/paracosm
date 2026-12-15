/**
 * A machine with no network, for tests that hold a run to a local model.
 *
 * `installOfflineGuard` lets the process open a connection to the loopback
 * ports it names and to nothing else. Every way a request leaves the process
 * passes through one of the places it patches:
 *
 * - the global `fetch`, which AgentOS's OpenAI, Anthropic and OpenRouter
 *   providers send with;
 * - `http.request`, `http.get`, `https.request` and `https.get`, which axios
 *   (AgentOS's Ollama provider) and most other clients send with;
 * - `net.Socket.prototype.connect`, under all of them, which Node's own
 *   `fetch`, `http`, `https` and `tls` call to open a socket.
 *
 * A request to another host or port is refused before a socket or a name
 * lookup starts: the call throws, and the attempt is recorded in `blocked`
 * as `host:port` so a test can assert that nothing tried to leave. `restore`
 * puts every patched function back.
 *
 * A child process gets the same guard from
 * tests/runtime/helpers/offline-guard-preload.ts.
 */
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { syncBuiltinESMExports } from 'node:module';

/** The names a request to this machine is sent to. */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/** The guard a test holds while it runs. */
export interface OfflineGuard {
  /** Each refused attempt, as `host:port`, in the order made. */
  blocked: string[];
  /** Puts back every function the guard replaced. */
  restore: () => void;
}

/** The error a refused request throws. */
export class OfflineGuardError extends Error {
  constructor(target: string) {
    super(`offline guard: a request to ${target} was refused; only the stub model on this machine may be reached`);
    this.name = 'OfflineGuardError';
  }
}

function hostOfUrl(url: URL): { host: string; port: number } {
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  return { host: url.hostname, port };
}

/** The host and port an `http.request` call names, in each form Node takes. */
function targetOfRequestArgs(args: unknown[], defaultPort: number): { host: string; port: number } {
  const [first, second] = args;
  if (typeof first === 'string' || first instanceof URL) {
    const url = new URL(String(first));
    const fromUrl = hostOfUrl(url);
    const override = (second && typeof second === 'object' ? second : {}) as { hostname?: string; host?: string; port?: number | string };
    return {
      host: override.hostname ?? override.host ?? fromUrl.host,
      port: override.port !== undefined ? Number(override.port) : fromUrl.port,
    };
  }
  const options = (first && typeof first === 'object' ? first : {}) as { hostname?: string; host?: string; port?: number | string; socketPath?: string };
  if (options.socketPath) return { host: options.socketPath, port: 0 };
  return {
    host: (options.hostname ?? options.host ?? 'localhost').replace(/:\d+$/, ''),
    port: options.port !== undefined ? Number(options.port) : defaultPort,
  };
}

/** The host and port a `socket.connect` call names; null for a local pipe or socket file. */
function targetOfConnectArgs(args: unknown[]): { host: string; port: number } | null {
  let first = args[0];
  // Node passes its own normalized [options, callback] pair through.
  if (Array.isArray(first)) first = first[0];
  if (first && typeof first === 'object') {
    const options = first as { host?: string; port?: number | string; path?: string };
    if (options.path) return null;
    return { host: options.host ?? 'localhost', port: Number(options.port) };
  }
  if (typeof first === 'number' || (typeof first === 'string' && /^\d+$/.test(first))) {
    return { host: typeof args[1] === 'string' ? args[1] : 'localhost', port: Number(first) };
  }
  // A string that is no port is a pipe path.
  return null;
}

/**
 * Refuse every connection but one to a loopback port in `allowedPorts`.
 * Returns the record of refused attempts and the function that lifts the
 * guard.
 */
export function installOfflineGuard(allowedPorts: readonly number[]): OfflineGuard {
  const blocked: string[] = [];
  const allowed = (host: string, port: number) => LOOPBACK.has(host) && allowedPorts.includes(port);
  const refuse = (host: string, port: number): never => {
    const target = `${host}:${port}`;
    blocked.push(target);
    throw new OfflineGuardError(target);
  };

  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const { host, port } = hostOfUrl(url);
    if (!allowed(host, port)) refuse(host, port);
    return realFetch(input, init);
  }) as typeof fetch;

  type RequestFn = typeof http.request;
  const wrap = (real: RequestFn, defaultPort: number): RequestFn => (function guarded(this: unknown, ...args: unknown[]) {
    const { host, port } = targetOfRequestArgs(args, defaultPort);
    if (!allowed(host, port)) refuse(host, port);
    return (real as (...a: unknown[]) => http.ClientRequest).apply(this, args);
  }) as RequestFn;
  const real = {
    httpRequest: http.request, httpGet: http.get,
    httpsRequest: https.request, httpsGet: https.get,
    connect: net.Socket.prototype.connect,
  };
  http.request = wrap(real.httpRequest, 80);
  http.get = wrap(real.httpGet as RequestFn, 80) as typeof http.get;
  https.request = wrap(real.httpsRequest as RequestFn, 443) as typeof https.request;
  https.get = wrap(real.httpsGet as RequestFn, 443) as typeof https.get;
  net.Socket.prototype.connect = function guardedConnect(this: net.Socket, ...args: unknown[]) {
    const target = targetOfConnectArgs(args);
    if (target && !allowed(target.host, target.port)) refuse(target.host, target.port);
    return (real.connect as (...a: unknown[]) => net.Socket).apply(this, args);
  } as typeof net.Socket.prototype.connect;
  // `import { request } from 'node:http'` reads the patched functions too.
  syncBuiltinESMExports();

  return {
    blocked,
    restore: () => {
      globalThis.fetch = realFetch;
      http.request = real.httpRequest;
      http.get = real.httpGet;
      https.request = real.httpsRequest;
      https.get = real.httpsGet;
      net.Socket.prototype.connect = real.connect;
      syncBuiltinESMExports();
    },
  };
}
