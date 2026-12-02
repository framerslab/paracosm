/**
 * Client-side helper for the async-job compile-from-seed endpoint.
 *
 * The server splits compile into start (`POST /compile-from-seed` →
 * 202 + jobId) and status (`POST /compile-from-seed/status` → 200 +
 * status). This avoids Cloudflare's 100s edge timeout on long
 * compiles by keeping every individual response sub-second.
 *
 * `compileScenarioWithPolling` does the full dance:
 *   1. POST start with the seed payload.
 *   2. If the server returns a fully-resolved scenario inline (cache
 *      hit), return it immediately — no polling round-trip.
 *   3. Otherwise poll status every `pollIntervalMs` until status is
 *      `'done'` (return scenario), `'error'` (throw with the message),
 *      or `timeoutMs` elapses (throw a timeout error).
 *
 * Cancellation: an optional `AbortSignal` aborts both the start POST
 * and the polling loop — if the user navigates away mid-compile the
 * server-side compile keeps running but the client stops listening.
 *
 * @module paracosm/dashboard/quickstart/compile-poll
 */
import type { ScenarioPackage } from '../../../../engine/types.js';

export interface CompileFromSeedPayload {
  seedText: string;
  sourceUrl?: string;
  domainHint?: string;
  actorCount?: number;
  /** Keep the current pick and Watch until the visitor explicitly loads the result. */
  readBeforeLoad?: true;
  ground?: true;
  /** The visitor's own OpenAI key from Settings: the draft and its compile run on it. */
  apiKey?: string;
  /** The visitor's own Anthropic key from Settings: the draft and its compile run on it. */
  anthropicKey?: string;
}

export interface CompileScenarioResult {
  scenario: ScenarioPackage;
  scenarioId: string;
  jobId: string;
}

interface CompilePollOptions {
  /** Poll a previously acknowledged job directly, without starting a compile. */
  resumeJobId?: string;
  /** Called when the server acknowledges the job, so a stopped wait can resume it. */
  onJobId?: (jobId: string) => void;
  onStatus?: (status: CompileStatus) => void;
  /** Override fetch — used by tests; defaults to global fetch. */
  fetchImpl?: typeof fetch;
  /** Override the wait between polls — used by tests. Default 2000 ms. */
  pollIntervalMs?: number;
  /** Hard cap on total elapsed time before throwing. Default 5 min. */
  timeoutMs?: number;
  /** Cancellation signal. Throws an `AbortError` when triggered. */
  signal?: AbortSignal;
  /** Override the wait primitive — used by tests to step time. */
  waitImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** Compile-job response shape — matches both the start endpoint's
 *  202 / inline-cache 200 response and the status endpoint's 200. */
export interface CompileStatus {
  elapsedMs?: number;
  steps?: Array<{ sequence: number; step: string; status: string }>;
  searches?: Array<{ sequence: number; status: string; query?: string; provider?: string }>;
  sources?: Array<{ sequence: number; title: string; link: string; domain: string }>;
  milestones?: Array<{ turn: number; title: string }>;
}

export class CompileRequestError extends Error {
  constructor(message: string, readonly status: number, readonly body: { error?: string; capacity?: number; retryAfter?: number; resetAt?: number } = {}) {
    super(message);
  }
}

interface JobResponse extends CompileStatus {
  jobId: string;
  status: 'pending' | 'done' | 'error';
  scenario?: ScenarioPackage;
  scenarioId?: string;
  error?: string;
}

const DEFAULT_POLL_INTERVAL_MS = 2000;
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

function defaultWait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function readJobResponse(res: Response): Promise<JobResponse> {
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`Compile returned non-JSON HTTP ${res.status} response`);
  }
  if (!res.ok && (!parsed || typeof parsed !== 'object')) {
    throw new Error(`Compile failed: HTTP ${res.status}`);
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Compile returned empty body');
  }
  return parsed as JobResponse;
}

/** Start or resume a compile and wait for its result. */
export async function compileScenarioWithPolling(
  payload: CompileFromSeedPayload,
  opts: CompilePollOptions = {},
): Promise<CompileScenarioResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const pollIntervalMs = opts.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const wait = opts.waitImpl ?? defaultWait;
  const startedAt = Date.now();
  const deadline = new AbortController();
  const signal = opts.signal ? AbortSignal.any([opts.signal, deadline.signal]) : deadline.signal;
  const timeout = setTimeout(() => deadline.abort(), timeoutMs);
  const timeoutError = () => new Error(
    `Compile is taking longer than ${Math.round(timeoutMs / 1000)}s. The server may still be working — please retry in a minute.`,
  );

  try {
    let job: JobResponse;
    if (opts.resumeJobId) {
      job = { jobId: opts.resumeJobId, status: 'pending' };
    } else {
      const startRes = await fetchImpl('/api/quickstart/compile-from-seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });
      if (!startRes.ok) {
        const body = await startRes.json().catch(() => ({} as { error?: string }));
        throw new CompileRequestError(body.error ?? `Compile failed: HTTP ${startRes.status}`, startRes.status, body);
      }
      job = await readJobResponse(startRes);
      opts.onJobId?.(job.jobId);
    }

    const jobId = job.jobId;
    while (true) {
      signal.throwIfAborted();
      opts.onStatus?.(job);
      if (job.status === 'done' && job.scenario) {
        return { scenario: job.scenario, scenarioId: job.scenario.id, jobId };
      }
      if (job.status === 'error') {
        throw new CompileRequestError(job.error ?? 'Compile failed', 422);
      }

      const remaining = timeoutMs - (Date.now() - startedAt);
      if (remaining <= 0) throw timeoutError();
      await wait(Math.min(remaining, pollIntervalMs), signal);
      if (Date.now() - startedAt >= timeoutMs) throw timeoutError();

      const statusRes = await fetchImpl('/api/quickstart/compile-from-seed/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, readBeforeLoad: payload.readBeforeLoad }),
        signal,
      });
      if (statusRes.status === 404) {
        throw new CompileRequestError('Compile job expired or not found. Press Compile to start it again.', 404);
      }
      if (!statusRes.ok) {
        const body = await statusRes.json().catch(() => ({} as { error?: string }));
        throw new Error(body.error ?? `Compile status check failed: HTTP ${statusRes.status}`);
      }
      job = await readJobResponse(statusRes);
    }
  } catch (error) {
    if (deadline.signal.aborted && !opts.signal?.aborted) throw timeoutError();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
