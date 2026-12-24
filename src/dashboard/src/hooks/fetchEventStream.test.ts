import test from 'node:test';
import assert from 'node:assert/strict';
import { FetchEventStream } from './fetchEventStream.js';

const HEADERS = { 'X-Paracosm-Run-Token': 'run-1.token' };
const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const bytes = (text: string) => new TextEncoder().encode(text);

/** A stream's answer that hands over these reads, then ends, or breaks with `error`. */
function streamOf(reads: Uint8Array[], error?: Error): Response {
  const left = [...reads];
  const body = new ReadableStream({
    pull(controller) {
      const next = left.shift();
      if (next) controller.enqueue(next);
      else if (error) controller.error(error);
      else controller.close();
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

/** What one stream asked for, and what its listeners heard. */
interface Heard {
  asked: Array<{ url: string; init?: RequestInit }>;
  events: Array<[string, string]>;
  errors: number;
}

/**
 * Opens a stream that is answered by `answer`, until it says it is over or
 * 50 ms after its first event, and `more` ms on; `on` runs at each event.
 */
async function hear(answer: () => Response | Promise<Response>, more = 20, on: (opened: FetchEventStream) => void = () => {}): Promise<Heard> {
  const heard: Heard = { asked: [], events: [], errors: 0 };
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    heard.asked.push({ url: String(url), init });
    return answer();
  }) as typeof fetch;
  try {
    const opened = new FetchEventStream('/events', HEADERS);
    const over = new Promise<void>(resolve => {
      for (const type of ['connected', 'sim', 'message']) {
        opened.addEventListener(type, event => {
          heard.events.push([event.type, (event as MessageEvent<string>).data]);
          on(opened);
          if (heard.events.length === 1) setTimeout(resolve, 50);
        });
      }
      opened.onerror = () => { heard.errors += 1; resolve(); };
    });
    await over;
    await new Promise(resolve => setTimeout(resolve, more));
    return heard;
  } finally {
    globalThis.fetch = real;
  }
}

test('each frame reaches the listeners of its event in order, wherever the network cuts it', async () => {
  const storm = { title: 'Dust \u2028 storm, 3 €' };
  const all = bytes(`: a comment\n\n${frame('connected', { runKey: 'run-1' })}${frame('sim', storm)}data: plain\n\n`);
  const cuts = Array.from({ length: all.length - 1 }, (_, index) => index + 1);
  for (const cut of cuts) {
    const { events } = await hear(() => streamOf([all.slice(0, cut), all.slice(cut)]), 0);
    assert.deepEqual(events, [['connected', '{"runKey":"run-1"}'], ['sim', JSON.stringify(storm)], ['message', 'plain']], `cut at ${cut}`);
  }
});

test('the request carries the headers it is given, asks for an event stream and takes no stored answer', async () => {
  const { asked } = await hear(() => streamOf([]));
  assert.deepEqual(asked.map(({ url, init }) => [url, init?.headers, init?.cache]), [
    ['/events', { Accept: 'text/event-stream', ...HEADERS }, 'no-store'],
  ]);
});

test('a stream that ends, breaks, is refused or is no stream says so once', async () => {
  const cases: Array<[string, () => Response | Promise<Response>, number]> = [
    ['it ended', () => streamOf([bytes(frame('sim', {}))]), 1],
    ['its connection broke', () => streamOf([bytes(frame('sim', {}))], new Error('connection reset')), 1],
    ['too many streams are open', () => new Response('{"error":"Too many open streams."}', { status: 429, headers: { 'Content-Type': 'application/json' } }), 0],
    ['a proxy answered with a page', () => new Response('<p>Sign in</p>', { headers: { 'Content-Type': 'text/html' } }), 0],
    ['nothing answered', () => Promise.reject(new TypeError('Failed to fetch')), 0],
  ];
  for (const [name, answer, frames] of cases) {
    const { events, errors } = await hear(answer);
    assert.deepEqual([events.length, errors], [frames, 1], name);
  }
});

test('a stream one of its listeners closes is heard no more: not the frame behind that one, nor its end', async () => {
  const reads = [bytes(frame('connected', {}) + frame('sim', {})), bytes(frame('sim', {}))];
  const { events, errors } = await hear(() => streamOf(reads), 20, opened => opened.close());
  assert.deepEqual([events, errors], [[['connected', '{}']], 0]);
});
