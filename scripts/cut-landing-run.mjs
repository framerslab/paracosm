#!/usr/bin/env node
/**
 * Cuts a saved pair run down to the record the home page plays.
 *
 *   node scripts/cut-landing-run.mjs <replay.sse> <session.json> [out.json]
 *
 * `<replay.sse>` is what `GET /sessions/:id/replay` serves for the saved run
 * to the visitor who made it, each turn's running cost included, and
 * `<session.json>` what `GET /sessions/:id` serves: the run's id, which the
 * page's link to the whole run and the server's pinned example name, and its
 * title. The record keeps the events src/dashboard/src/landing/replayDigest.ts
 * reads, in the order they were sent, each cut to the fields the page shows:
 * the figures of the scenario's header, and of a person's memory only what
 * they said of that turn's event. A tool's code and tests are not among them.
 * Watch opens those from the saved run itself.
 *
 * The run must have recorded the colony both leaders started from
 * (`startingColony` in its `active_scenario` event).
 *
 * Chat's example is the same run: cut its record from the same replay with
 * scripts/cut-chat-example-run.mjs.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , input, about, output = 'src/dashboard/src/landing/pinned-run.json'] = process.argv;
if (!input || !about) {
  console.error('usage: node scripts/cut-landing-run.mjs <replay.sse> <session.json> [out.json]');
  process.exit(2);
}
const { meta } = JSON.parse(readFileSync(about, 'utf-8'));

const frames = readFileSync(input, 'utf-8').split('\n\n').filter(frame => frame.startsWith('event: ')).map(frame => {
  const [eventLine, ...rest] = frame.split('\n');
  return { event: eventLine.slice(7), data: JSON.parse(rest.filter(line => line.startsWith('data: ')).map(line => line.slice(6)).join('\n')) };
});

const pick = (source, keys) => Object.fromEntries(keys.filter(key => source?.[key] !== undefined && source[key] !== null).map(key => [key, source[key]]));
const TURN = ['turn', 'time'];
/** The most people of note a run has (OF_NOTE in src/dashboard/src/components/viz/grid/crowd.ts). */
const OF_NOTE = 5;

const opening = frames.find(frame => frame.event === 'active_scenario')?.data;
const roster = frames.find(frame => frame.event === 'status' && Array.isArray(frame.data.actors))?.data.actors ?? [];
const colony = opening?.startingColony;
if (roster.length !== 2) throw new Error(`The run has ${roster.length} leaders; the home page plays a pair.`);
if (!Array.isArray(colony?.agents)) throw new Error('The run records no starting colony.');
const header = Array.isArray(opening.headerMetrics) ? opening.headerMetrics.map(metric => metric.id) : [];
/** The figures the page has a row for: the scenario's header, or every one where the run names no header. */
const figures = metrics => (header.length > 0 ? pick(metrics, header) : metrics ?? {});
/** The people the page names, whose own words a snapshot keeps, by its rule: those featured and alive in the first roster that features anyone (peopleOfNote in crowd.ts). */
const noted = new Set(frames.filter(({ event, data }) => event === 'sim' && data.type === 'systems_snapshot')
  .map(({ data }) => (data.data.agents ?? []).filter(agent => agent.featured && agent.alive !== false))
  .find(featured => featured.length > 0)?.slice(0, OF_NOTE).map(agent => agent.agentId));

/** Each leader's event now, in the words a person's memory opens with. */
const event = new Map();

const sim = {
  turn_start: (data, leader) => {
    event.set(leader, data.title);
    return { ...pick(data, [...TURN, 'title', 'emergent', 'births', 'deaths']), metrics: pick(data.metrics, ['population']) };
  },
  specialist_done: data => ({
    ...pick(data, [...TURN, 'department']),
    citationList: (data.citationList ?? []).map(source => pick(source, ['text', 'url'])),
  }),
  forge_attempt: data => pick(data, [...TURN, 'department', 'name', 'approved', 'confidence', 'description', 'inputFields', 'outputFields', 'errorReason']),
  decision_made: data => pick(data, [...TURN, 'decision']),
  outcome: data => pick(data, [...TURN, 'outcome']),
  agent_reactions: data => ({
    ...pick(data, TURN),
    reactions: (data.reactions ?? []).map(reaction => pick(reaction, ['agentId', 'name', 'mood', 'quote'])),
  }),
  turn_done: data => ({ ...pick(data, TURN), metrics: figures(data.metrics), _cost: pick(data._cost, ['totalCostUSD', 'llmCalls', 'totalTokens']) }),
  systems_snapshot: (data, leader) => ({
    ...pick(data, [...TURN, 'population', 'morale', 'foodReserve', 'births', 'deaths']),
    agents: (data.agents ?? []).map(agent => {
      const said = noted.has(agent.agentId) ? agent.shortTermMemory?.at(-1) : undefined;
      return {
        ...pick(agent, ['agentId', 'name', 'department', 'rank', 'alive', 'marsborn', 'featured', 'mood']),
        ...(said?.startsWith(`Event "${event.get(leader)}": `) ? { shortTermMemory: [said] } : {}),
      };
    }),
  }),
};

/** The frames that are not a turn's, each with what is kept of it; a frame that is not named here is left out. */
const other = {
  active_scenario: data => pick(data, ['id', 'name', 'settlementNoun', 'populationNoun', 'departments', 'kind']),
  status: data => (Array.isArray(data.actors)
    ? { ...pick(data, ['phase']), actors: data.actors.map(actor => pick(actor, ['name', 'archetype', 'unit', 'hexaco', 'traitProfile', 'instructions'])) } : null),
  result: ({ leader, artifact }) => ({
    leader,
    artifact: { metadata: { ...pick(artifact?.metadata, ['runId']), scenario: pick(artifact?.metadata?.scenario, ['id', 'name']), ...pick(artifact?.metadata, ['seed', 'startedAt', 'completedAt']) } },
  }),
  verdict: data => pick(data, ['winner', 'winnerName', 'headline']),
  complete: data => pick(data, ['timestamp']),
};

const events = frames.flatMap(({ event: kind, data }) => {
  if (kind === 'sim') return sim[data.type] ? [{ event: kind, data: { type: data.type, leader: data.leader, data: sim[data.type](data.data ?? {}, data.leader) } }] : [];
  const kept = other[kind]?.(data);
  return kept ? [{ event: kind, data: kept }] : [];
});

const only = kind => events.find(({ event: one }) => one === kind)?.data;
const turns = new Set(events.flatMap(({ data }) => (data.type === 'turn_done' ? [data.data.turn] : []))).size;
const [scenario, verdict] = [opening.name, only('verdict')];
const start = {
  agents: colony.agents.map(agent => ({ ...pick(agent, ['agentId', 'name', 'department']), featured: agent.featured === true, alive: agent.alive !== false })),
  ...(colony.metrics ? { metrics: figures(colony.metrics) } : {}),
};
const line = value => JSON.stringify(value);
const record = `{
 "about": ${line(`The ${scenario} pair run the home page plays: ${roster[0].name} against ${roster[1].name}, seed ${only('result')?.artifact.metadata.seed}, ${turns} turns, ${start.agents.length} people, finished ${only('complete')?.timestamp} (session ${meta.id}, ${frames.length} events), as GET /sessions/<id>/replay served it. Cut by scripts/cut-landing-run.mjs, which says what is kept. The dashboard's build writes the page's digest from this file (src/dashboard/src/landing/replayDigest.ts).`)},
 "session": ${line(meta.id)},
 "title": ${line(meta.title ?? '')},
 "scenario": ${line(scenario)},
 "eventCount": ${frames.length},
 "start": {
  "agents": [
${start.agents.map(agent => `   ${line(agent)}`).join(',\n')}
  ]${start.metrics ? `,\n  "metrics": ${line(start.metrics)}` : ''}
 },
 "events": [
${events.map(event => `  ${line(event)}`).join(',\n')}
 ]
}
`;
writeFileSync(output, record);
console.log(`${output}: ${events.length} of ${frames.length} events, ${Math.round(record.length / 1024)} KB, ${verdict?.winnerName ?? 'nobody'} wins`);
