/**
 * The dashboard server as a first-time visitor meets Chat, on a port of its
 * own, for the spec that walks the Chat tab's first visit
 * (tests-e2e/specs/chat-first-visit.spec.ts).
 *
 * The server code is the real one, over HTTP: it serves a saved pair run's
 * record kept for tests (tests/fixtures/example-run/chat-example-run.json) as
 * the example's (GET /chat-example-run.json), so the Chat specs can quote its
 * people and turns while the example the product ships changes. It counts
 * the hour's chat messages (GET /rate-limit) and answers POST /chat from
 * that record. No run is live on it. Only the agent factory is a stub, so
 * no model is called: its answer says who the route built (the person's
 * name and role, the leader, how many records they hold and the run they
 * come from) and repeats the question, so a test reads on the page what the
 * route did with the id, the leader and the run the panel sent. As a model
 * is asked to, it ends on a line that names records it drew on: the first
 * and the last the route gave it for the question, and one id it was never
 * given; a question that holds "name no record" names none.
 *
 * Its session store holds one saved run, the example run's own events
 * stored as the server stores a finished run, so `/sim?replay=<id>` plays
 * it and Chat lists and asks its people by that id. The server's own
 * GET /sessions lists it.
 */
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMarsServer, type CreateMarsServerOptions } from '../../src/server/server-app.js';
import { openSessionStore, type TimestampedEvent } from '../../src/server/stores/session.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';

const appDir = mkdtempSync(join(tmpdir(), 'paracosm-e2e-chat-example-'));
const runsDir = join(appDir, 'runs');
mkdirSync(runsDir, { recursive: true });

const RECORD = fileURLToPath(new URL('../../tests/fixtures/example-run/chat-example-run.json', import.meta.url));
const record = JSON.parse(readFileSync(RECORD, 'utf-8')) as {
  scenarioId: string;
  scenario: string;
  leaders: Array<{ name: string; archetype: string; unit: string }>;
  events: Array<{ type: string; leader: string; data: Record<string, unknown> }>;
};

const HEXACO: Record<string, Record<string, number>> = {
  'Aria Chen': { openness: 0.95, conscientiousness: 0.35, extraversion: 0.85, agreeableness: 0.55, emotionality: 0.3, honestyHumility: 0.65 },
  'Dietrich Voss': { openness: 0.25, conscientiousness: 0.97, extraversion: 0.3, agreeableness: 0.6, emotionality: 0.7, honestyHumility: 0.9 },
};
const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const frames = [
  sse('active_scenario', {
    id: record.scenarioId, name: record.scenario, settlementNoun: 'colony', populationNoun: 'colonists',
    departments: 5, seedText: null, runKey: 'chat-example-saved-run', forkedFrom: null, kind: 'pair',
  }),
  sse('status', { phase: 'starting', maxTurns: 6, customEvents: [] }),
  sse('status', { phase: 'parallel', actors: record.leaders.map(leader => ({ ...leader, hexaco: HEXACO[leader.name] ?? {} })) }),
  ...record.events.map(event => sse('sim', event)),
  sse('complete', { timestamp: '2026-11-18T18:14:23.123Z' }),
];
const startTs = Date.parse('2026-11-18T18:10:00.000Z');
const events: TimestampedEvent[] = frames.map((frame, index) => ({ ts: startTs + index * 250, sse: frame }));

const sessionStore = openSessionStore(join(appDir, 'data', 'sessions.db'));
await sessionStore.saveSession(events, {
  scenarioId: record.scenarioId,
  scenarioName: record.scenario,
  leaderA: record.leaders[0].name,
  leaderB: record.leaders[1].name,
});

// Like the server's agent pool, the stub keeps one agent a conversation: the
// first question in a conversation reaches a new agent, a later one the agent
// that answered before, so the route sends it the question alone. A request
// with no conversation id reaches a new agent each time.
const keptAgents = new Set<string>();
const chatAgent = (async (
  profile: { agentId: string; name: string; role?: string },
  memories: unknown[],
  opts: { leader?: string; runKey?: string; visitor?: string; conversation?: string },
) => {
  const key = [opts.visitor ?? '', opts.conversation ?? '', opts.runKey ?? '', opts.leader ?? '', profile.agentId].join('\u0000');
  const isNew = opts.conversation === undefined || !keptAgents.has(key);
  if (opts.conversation !== undefined) keptAgents.add(key);
  // The route hands the model the records a question bears on, each under
  // its id, and asks it to name the ones it used on a last line. The stub
  // names the first and the last it was given, and one id it was never
  // given, which the route must drop.
  const replyTo = (message: string): string => {
    const given = [...message.matchAll(/^\[(t\d+-[a-z]+-\d+)\]/gm)].map(match => match[1]);
    const question = /^You are asked: (.*)$/m.exec(message)?.[1] ?? message;
    const named = given.length === 0 || /name no record/i.test(question)
      ? 'none'
      : [...new Set([given[0], given[given.length - 1]]), 't99-crisis-1'].map(id => `[${id}]`).join(', ');
    // A question that holds "at length" is answered at more length than a panel beside the run shows at once.
    const more = /at length/i.test(question) ? ` ${Array.from({ length: 40 }, (_, line) => `This is line ${line + 1} of a long account.`).join(' ')}` : '';
    return `${profile.name}, ${profile.role ?? 'no role'}, under ${opts.leader}: ${memories.length} records of ${opts.runKey}. You asked: ${question}${more}\nDrew on: ${named}`;
  };
  return {
    isNew,
    model: 'stub-chat-model',
    session: {
      send: async (message: string) => ({ text: replyTo(message), usage: { totalTokens: 120, costUSD: 0 } }),
      // As a model does, the stub writes its reply a word at a time. A
      // question that holds "slowly" is answered with a pause before each
      // word, so a test can read the answer while it is written and stop it.
      stream: (message: string, options?: { abortSignal?: AbortSignal }) => {
        const text = replyTo(message);
        const slowly = /slowly/i.test(/^You are asked: (.*)$/m.exec(message)?.[1] ?? message);
        return {
          fullStream: (async function* () {
            for (const word of text.match(/\S+\s*/g) ?? [text]) {
              if (slowly) await new Promise(resolve => setTimeout(resolve, 150));
              if (options?.abortSignal?.aborted) return;
              yield { type: 'text', text: word };
            }
          })(),
          text: Promise.resolve(text),
          usage: Promise.resolve({ totalTokens: 120, costUSD: 0 }),
          responseModel: Promise.resolve(undefined),
        };
      },
    },
  };
}) as unknown as NonNullable<CreateMarsServerOptions['chatAgent']>;

const server = createMarsServer({
  env: {
    ...process.env,
    APP_DIR: appDir,
    PARACOSM_OUTPUT_DIR: runsDir,
    PARACOSM_HOSTED_DEMO: '',
    CHAT_RATE_LIMIT: '30',
    // Each test sends an address of its own in x-real-ip, so no two share an hour's count.
    PARACOSM_CLIENT_IP_HEADER: 'x-real-ip',
  },
  // A limit on runs turns the server's limits on, the hour's chat messages among them.
  maxSimsPerDay: 3,
  runHistoryStore: createNoopRunHistoryStore(),
  sessionStore,
  chatAgent,
  chatExampleRunPath: RECORD,
  getDigitalTwinWorld: async () => null,
});
server.listen(Number(process.env.PORT ?? 3490));
