/**
 * A turn's event reaches the page whole.
 *
 * Watch shows each event's description under a two-line fold with "Read the
 * whole crisis". The orchestrator cut every `event_start` description to its
 * first 200 characters, so a longer event opened to the same 200 characters
 * and the rest of it never reached the page.
 *
 * The run is the real turn loop on Mars Genesis with the stub model
 * (helpers/stub-model-mars-run.ts), its Landfall milestone given a
 * description longer than 200 characters.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { runMarsWithStubModel } from './helpers/stub-model-mars-run.js';

test('event_start carries the whole event description', async () => {
  const description = `${'The canyon rim shifts under the lander as the dust settles. '.repeat(6)}Choose before the next storm.`;
  assert.ok(description.length > 200);
  const milestone = marsScenario.hooks.getMilestoneEvent!;
  const scenario = {
    ...marsScenario,
    hooks: {
      ...marsScenario.hooks,
      getMilestoneEvent: (turn: number, maxTurns: number) => {
        const event = milestone(turn, maxTurns);
        return event && { ...event, description };
      },
    },
  };
  const events: Array<{ type: string; data: Record<string, unknown> }> = [];
  await runMarsWithStubModel({ scenario, onEvent: event => { events.push(JSON.parse(JSON.stringify(event))); } });
  const starts = events.filter(event => event.type === 'event_start');
  assert.ok(starts.length > 0, 'the run emitted its events');
  for (const start of starts) assert.equal(start.data.description, description);
});
