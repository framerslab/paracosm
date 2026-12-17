/**
 * The orders each leader of the landing page's saved run carries in the
 * digest (`ReplayLeader.instructions`), which the leader's card on the home
 * page shows in full.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildLandingReplay, type SavedRun } from './replayDigest';
import { leaderTraits } from '../components/shared/leaderTraits';

const scenarios = fileURLToPath(new URL('../../../../scenarios/', import.meta.url));
const scenarioFiles = readdirSync(scenarios).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(scenarios + name, 'utf-8')) as unknown);
const pinned = JSON.parse(readFileSync(new URL('./pinned-run.json', import.meta.url), 'utf-8')) as SavedRun;
const mars = JSON.parse(readFileSync(scenarios + 'mars.json', 'utf-8')) as {
  presets: Array<{ leaders: Array<{ name: string; archetype: string; instructions: string; hexaco: Record<string, number> }> }>;
};

/** The run's opening roster, as its `status` frame records each leader. */
function rosterOf(run: SavedRun): Array<Record<string, unknown>> {
  const status = run.events.find(event => event.event === 'status') as { data: { actors: Array<Record<string, unknown>> } };
  return status.data.actors;
}

describe("each leader's orders in the digest", () => {
  it("are the scenario's own orders for a leader the run's stream records none for, when that leader is the scenario's preset leader", () => {
    // The pinned run's stream records each leader's name, archetype and scores, and no orders.
    assert.ok(rosterOf(pinned).every(actor => actor.instructions === undefined));
    const digest = buildLandingReplay(pinned, scenarioFiles);
    for (const leader of digest.leaders) {
      const preset = mars.presets[0].leaders.find(candidate => candidate.name === leader.name);
      assert.ok(preset, `Mars Genesis presets ${leader.name}`);
      assert.equal(leader.instructions, preset.instructions, leader.name);
    }
    assert.match(digest.leaders[0].instructions, /^You are Aria Chen, "The Visionary\."/);
    // The card says these are the scenario's orders, not orders the run recorded.
    assert.deepEqual(digest.leaders.map(leader => leader.instructionsFrom), ['scenario', 'scenario']);
  });

  it('are the orders the run records for a leader, whatever its scenario file says', () => {
    const run = structuredClone(pinned);
    rosterOf(run)[1].instructions = 'You are Dietrich Voss. Build the second greenhouse before the first winter.';
    const digest = buildLandingReplay(run, scenarioFiles);
    assert.equal(digest.leaders[1].instructions, 'You are Dietrich Voss. Build the second greenhouse before the first winter.');
    assert.equal(digest.leaders[1].instructionsFrom, 'run');
    assert.equal(digest.leaders[0].instructions, mars.presets[0].leaders[0].instructions);
  });

  it("are read from a leader's result when its artifact records them and the stream's roster does not", () => {
    const run = structuredClone(pinned);
    const result = run.events.find(event => event.event === 'result' && (event.data as { leader?: string }).leader === 'visionary')!;
    const artifact = (result.data as { artifact: Record<string, unknown> }).artifact;
    artifact.scenarioExtensions = { paracosmInternal: { leader: { name: 'Aria Chen', instructions: 'You are Aria Chen. Try the dust-seal trial on one habitat first.' } } };
    const digest = buildLandingReplay(run, scenarioFiles);
    assert.equal(digest.leaders[0].instructions, 'You are Aria Chen. Try the dust-seal trial on one habitat first.');
  });

  it('are empty for a leader the run records no orders for and its scenario holds no such leader', () => {
    const run = structuredClone(pinned);
    // Not the preset leader: one score differs from the scenario file's.
    (rosterOf(run)[0].hexaco as Record<string, number>).openness = 0.5;
    const digest = buildLandingReplay(run, scenarioFiles);
    assert.equal(digest.leaders[0].instructions, '');
    assert.equal(digest.leaders[0].instructionsFrom, 'none');
    assert.equal(digest.leaders[1].instructions, mars.presets[0].leaders[1].instructions);
  });
});

describe("each leader's trait scores in the digest", () => {
  it("keep a leader's profile on another trait model, so its card shows that model's own axes", () => {
    const run = structuredClone(pinned);
    const profile = { modelId: 'ai-agent', traits: { exploration: 0.35, 'verification-rigor': 0.92, deference: 0.7, 'risk-tolerance': 0.2, transparency: 0.85, 'instruction-following': 0.6 } };
    const actor = rosterOf(run)[1];
    delete actor.hexaco;
    actor.traitProfile = profile;
    const digest = buildLandingReplay(run, scenarioFiles);
    assert.deepEqual(digest.leaders[1].traitProfile, profile);
    assert.deepEqual(digest.leaders[1].hexaco, {});
    const traits = leaderTraits(digest.leaders[1]);
    assert.equal(traits.modelName, 'AI Agent');
    assert.deepEqual(traits.rows.map(row => row.label), ['Exploration', 'Verification rigor', 'Deference', 'Risk tolerance', 'Transparency', 'Instruction following']);
    // A HEXACO leader carries no profile of another model.
    assert.equal(digest.leaders[0].traitProfile, undefined);
  });
});
