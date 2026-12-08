#!/usr/bin/env node
/**
 * Cuts a saved pair run down to the record Chat's example run ships with.
 *
 *   node scripts/cut-chat-example-run.mjs <replay.sse> [out.json]
 *
 * `<replay.sse>` is what `GET /sessions/:id/replay` serves for the saved run
 * the landing page plays (the session `src/dashboard/src/landing/pinned-run.json`
 * names). The record keeps, for each leader, the six kinds of event the chat
 * route reads (`turn_start`, `agent_reactions`, `specialist_done`,
 * `decision_made`, `outcome` and `systems_snapshot`), each cut to the fields
 * Chat reads: a person's id, name, department, role, rank, age, partner and
 * children in every snapshot, a person's own words and trait scores in every
 * reaction, a department's summary, the leader's decision and how the turn
 * ended. No cost figure, citation list, tool or prompt is kept.
 *
 * The dashboard's build writes the record beside itself as
 * `chat-example-run.json` (src/dashboard/vite.config.ts); the server answers
 * `POST /chat` with `run: "example"` from the same file.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , input, output = 'src/dashboard/src/landing/chat-example-run.json'] = process.argv;
if (!input) {
  console.error('usage: node scripts/cut-chat-example-run.mjs <replay.sse> [out.json]');
  process.exit(2);
}

const frames = readFileSync(input, 'utf-8').split('\n\n').filter(frame => frame.startsWith('event: '));
const read = frame => {
  const [eventLine, ...rest] = frame.split('\n');
  const data = rest.filter(line => line.startsWith('data: ')).map(line => line.slice(6)).join('\n');
  return { event: eventLine.slice(7), data: JSON.parse(data) };
};

const pick = (source, keys) => {
  const out = {};
  for (const key of keys) if (source[key] !== undefined && source[key] !== null) out[key] = source[key];
  return out;
};

const PERSON = ['agentId', 'name', 'department', 'role', 'rank', 'alive', 'marsborn', 'age', 'partnerId', 'childrenIds'];
const REACTION = [
  'agentId', 'name', 'age', 'department', 'role', 'specialization', 'marsborn', 'quote', 'mood',
  'hexaco', 'psychScore', 'boneDensity', 'radiation',
];

const cut = {
  turn_start: data => (data.title && data.title !== 'Director generating...'
    ? pick(data, ['turn', 'time', 'title', 'category', 'crisis', 'turnSummary', 'emergent', 'births', 'deaths'])
    : null),
  agent_reactions: data => ({
    ...pick(data, ['turn', 'time']),
    reactions: (data.reactions ?? []).map(reaction => ({
      ...pick(reaction, REACTION),
      ...(Array.isArray(reaction.memory?.relationships) && reaction.memory.relationships.length > 0
        ? { memory: { relationships: reaction.memory.relationships.map(r => pick(r, ['name', 'sentiment'])) } }
        : {}),
    })),
  }),
  specialist_done: data => pick(data, ['turn', 'time', 'department', 'summary']),
  decision_made: data => pick(data, ['turn', 'time', 'decision', 'eventIndex']),
  outcome: data => pick(data, ['turn', 'time', 'outcome', 'category', 'emergent', 'eventIndex']),
  systems_snapshot: data => ({
    ...pick(data, ['turn', 'time']),
    agents: (data.agents ?? []).map(agent => pick(agent, PERSON)),
  }),
};

let scenario;
let leaders = [];
const events = [];
for (const frame of frames) {
  const { event, data } = read(frame);
  if (event === 'active_scenario') scenario = data;
  if (event === 'status' && data.phase === 'parallel' && Array.isArray(data.actors)) {
    leaders = data.actors.map(actor => pick(actor, ['name', 'archetype', 'unit']));
  }
  if (event !== 'sim' || !cut[data.type]) continue;
  const kept = cut[data.type](data.data ?? {});
  if (kept) events.push({ type: data.type, leader: data.leader, data: kept });
}

if (!scenario || leaders.length < 2 || events.length === 0) {
  console.error('This replay holds no pair run: no scenario, fewer than two leaders, or no event Chat reads.');
  process.exit(1);
}

const session = /sessions\/([A-Za-z0-9-]+)\/replay/.exec(process.env.CHAT_EXAMPLE_SOURCE ?? '')?.[1];
const record = {
  about: 'The Mars Genesis pair run the landing page plays, cut to what Chat reads: every person of both colonies at each turn, their own words, the departments\' summaries, the leaders\' decisions and how each turn ended. Written by scripts/cut-chat-example-run.mjs.',
  ...(session ? { session } : {}),
  scenarioId: scenario.id,
  scenario: scenario.name,
  settlementNoun: scenario.settlementNoun,
  populationNoun: scenario.populationNoun,
  leaders,
  events,
};
writeFileSync(output, `${JSON.stringify(record)}\n`);
console.log(`${output}: ${events.length} events, ${leaders.length} leaders`);
