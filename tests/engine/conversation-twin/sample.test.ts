import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ConversationTwinSchema,
  DEFAULT_GRID_24,
  IPIP_HEXACO_NORM_2007,
  MINI_IPIP_NORM_2011,
  hexacoChatUserModel,
  pickCues,
  sampleTwinProfiles,
} from '../../../src/engine/conversation-twin/index.js';
import type { NormTable, TraitGrid, TraitProfileDraw } from '../../../src/engine/conversation-twin/index.js';
import { zOfPercentile } from '../../../src/engine/conversation-twin/sample.js';

const norm = IPIP_HEXACO_NORM_2007;
const DOMAINS = Object.keys(norm.domains);
/** One cell that takes every draw. */
const ANYONE: TraitGrid = { id: 'anyone', cells: [{ id: 'anyone', traits: {} }] };

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Pearson's r of two columns. */
function correlation(x: readonly number[], y: readonly number[]): number {
  const [mx, my] = [mean(x), mean(y)];
  const cross = mean(x.map((value, i) => (value - mx) * (y[i] - my)));
  return cross / Math.sqrt(mean(x.map((v) => (v - mx) ** 2)) * mean(y.map((v) => (v - my) ** 2)));
}

describe('sampleTwinProfiles, one seed', () => {
  it('gives the same bytes twice, and other bytes for another seed', () => {
    const draw = (seed: string) => JSON.stringify(sampleTwinProfiles({ n: 24, grid: DEFAULT_GRID_24, norm, seed }));
    assert.equal(draw('pool-a'), draw('pool-a'));
    assert.notEqual(draw('pool-a'), draw('pool-b'));
  });

  it('gives profile i the same person however many are drawn', () => {
    const few = sampleTwinProfiles({ n: 5, grid: DEFAULT_GRID_24, norm, seed: 'pool-a' });
    assert.deepEqual(sampleTwinProfiles({ n: 30, grid: DEFAULT_GRID_24, norm, seed: 'pool-a' }).slice(0, 5), few);
    assert.deepEqual(few.map((profile) => profile.traitScale.draw), [0, 1, 2, 3, 4].map((index) => ({ seed: 'pool-a', index })));
  });
});

describe('sampleTwinProfiles, 20,000 draws with nothing asked of them', () => {
  const draws = sampleTwinProfiles({ n: 20_000, grid: ANYONE, norm, seed: 'unconstrained' });
  const column = (domain: string) => draws.map((draw) => draw.personality[domain]);

  it('spreads each trait evenly over the percentiles', () => {
    // The share below a decile has a standard error of at most 0.5 / sqrt(20000) = 0.0035.
    for (const domain of DOMAINS) {
      const values = column(domain);
      for (let decile = 0.1; decile < 0.95; decile += 0.1) {
        const share = values.filter((value) => value <= decile).length / values.length;
        assert.ok(Math.abs(share - decile) < 0.015, `${domain}: ${share} at or below ${decile.toFixed(1)}`);
      }
    }
  });

  it('keeps the fifteen correlations of the norm within 0.03', () => {
    const z = Object.fromEntries(DOMAINS.map((domain) => [domain, column(domain).map(zOfPercentile)]));
    assert.equal(norm.correlations.length, 15);
    for (const { a, b, r } of norm.correlations) {
      const drawn = correlation(z[a], z[b]);
      assert.ok(Math.abs(drawn - r) < 0.03, `${a} and ${b}: ${drawn.toFixed(3)} against ${r}`);
    }
  });

  it('moves Emotionality by the published difference where a sex is stated, and nothing else', () => {
    const n = 8000;
    const sex = Array.from({ length: n }, (_, i) => (i % 2 === 0 ? 'female' as const : 'male' as const));
    const stated = sampleTwinProfiles({ n, grid: ANYONE, norm, seed: 'unconstrained', sex });
    const women = stated.filter((draw) => draw.sex === 'female');
    const men = stated.filter((draw) => draw.sex === 'male');
    const gap = mean(women.map((d) => zOfPercentile(d.personality.emotionality)))
      - mean(men.map((d) => zOfPercentile(d.personality.emotionality)));
    // d = 0.96, with a standard error of sqrt(2 / 4000) = 0.022.
    assert.ok(Math.abs(gap - 0.96) < 0.1, String(gap));
    for (const domain of DOMAINS.filter((id) => id !== 'emotionality')) {
      assert.deepEqual(stated.map((d) => d.personality[domain]), draws.slice(0, n).map((d) => d.personality[domain]));
    }
  });
});

describe('DEFAULT_GRID_24', () => {
  const draws = sampleTwinProfiles({ n: 48, grid: DEFAULT_GRID_24, norm, seed: 'pool-a' });
  const blocks: TraitProfileDraw[][] = [draws.slice(0, 24), draws.slice(24)];

  it('fills every cell with a draw that fits it', () => {
    assert.equal(new Set(DEFAULT_GRID_24.cells.map((cell) => cell.id)).size, 24);
    draws.forEach((draw, index) => {
      const cell = DEFAULT_GRID_24.cells[index % 24];
      assert.equal(draw.cell, cell.id);
      for (const [domain, range] of [...Object.entries(cell.traits), ['patience', cell.patience] as const]) {
        const value = domain === 'patience' ? draw.facets.patience : draw.personality[domain];
        assert.ok(range && value >= range.min && value <= range.max, `${draw.cell}: ${domain} ${value}`);
      }
    });
  });

  it('has each trait low in four twins of a block and high in four, two traits to a twin', () => {
    for (const block of blocks) {
      for (const domain of DOMAINS) {
        assert.equal(block.filter((draw) => draw.personality[domain] <= 0.3).length, 4, `${domain} low`);
        assert.equal(block.filter((draw) => draw.personality[domain] >= 0.7).length, 4, `${domain} high`);
      }
      for (const draw of block) {
        const values = Object.values(draw.personality);
        assert.equal(values.filter((value) => value > 0.35 && value < 0.65).length, 4);
        assert.equal(pickCues({ modelId: 'hexaco-chat-user', traits: draw.personality }, hexacoChatUserModel).length, 2);
      }
    }
  });

  it('has twelve friction-prone twins in a block, eight of them with Agreeableness between 0.35 and 0.50', () => {
    for (const block of blocks) {
      const prone = block.filter((draw) => draw.facets.patience <= 0.3);
      assert.equal(prone.length, 12);
      assert.equal(prone.filter((d) => d.personality.agreeableness > 0.35 && d.personality.agreeableness <= 0.5).length, 8);
      assert.equal(prone.filter((d) => d.personality.agreeableness <= 0.3).length, 4);
    }
  });

  it('is filled well inside the bound on tries', () => {
    // Its slowest cell takes at least one draw in 3,500: 100,000 tries miss it with probability exp(-28).
    assert.ok(draws.every((draw) => draw.tries < 100_000), String(Math.max(...draws.map((draw) => draw.tries))));
  });

  it("gives a profile whose fields go into a twin's record", () => {
    const [draw] = draws;
    const parsed = ConversationTwinSchema.safeParse({
      id: 'twin-0',
      subject: { id: 'twin-0', name: 'Sam', personality: draw.personality },
      traitScale: draw.traitScale,
      facets: draw.facets,
      style: { length: 'medium', register: 'casual', directness: 'polite', emoji: true, typos: 'none', words: [10, 60] },
      goals: { longTerm: 'learn to cook', bySession: ['a first recipe'] },
      values: ['patience', 'humour'],
      patience: { strikes: draw.facets.patience <= 0.15 ? 2 : 3, from: 'facets.patience' },
      plants: [],
      contradictionPhrases: {},
    });
    assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
  });
});

describe('sampleTwinProfiles, what it refuses', () => {
  const draw = (change: Partial<Parameters<typeof sampleTwinProfiles>[0]>) =>
    () => sampleTwinProfiles({ n: 1, grid: ANYONE, norm, seed: 's', ...change });
  const withCorrelations = (correlations: NormTable['correlations']): NormTable => ({ ...norm, id: 'changed', correlations });

  it('names a cell no draw fits', () => {
    const one = { min: 0.5, max: 0.5001 };
    const grid: TraitGrid = {
      id: 'narrow',
      cells: [
        { id: 'anyone', traits: {} },
        { id: 'the exact middle', traits: Object.fromEntries(DOMAINS.map((domain) => [domain, one])) },
      ],
    };
    assert.throws(draw({ n: 2, grid, maxTries: 500 }), /cell "the exact middle" of grid "narrow" could not be filled: none of 500 draws/);
  });

  it('names a range that holds nothing, and a domain the norm lacks', () => {
    const grid = (traits: TraitGrid['cells'][number]['traits']): TraitGrid => ({ id: 'g', cells: [{ id: 'c', traits }] });
    assert.throws(draw({ grid: grid({ openness: { min: 0.7, max: 0.3 } }) }), /cell "c": the range of openness holds no percentile/);
    assert.throws(draw({ grid: grid({ neuroticism: { min: 0, max: 0.3 } }) }), /cell "c": the norm has no domain neuroticism/);
  });

  it('refuses a range that leaves the percentiles, instead of drawing from another one', () => {
    for (const range of [{ min: -1, max: 2 }, { min: 0.7, max: 70 }, { min: Number.NaN, max: 0.3 }]) {
      const grid: TraitGrid = { id: 'g', cells: [{ id: 'c', traits: {}, patience: range }] };
      assert.throws(draw({ grid }), /cell "c": the range of patience must lie between 0 and 1/);
    }
  });

  it('refuses a norm without the six domains, which would leave traits out of a profile', () => {
    const { openness: _openness, ...five } = norm.domains;
    assert.throws(draw({ norm: { ...norm, domains: five } }), /must have the six HEXACO domains and no other: it lacks openness$/);
    assert.throws(draw({ norm: { ...norm, domains: { ...norm.domains, luck: norm.domains.openness } } }), /it has luck$/);
  });

  it('refuses correlations no set of people can have', () => {
    // Two traits that each go with a third at 0.9 cannot run against each other at -0.9.
    const impossible: Record<string, number> = {
      'honestyHumility emotionality': 0.9, 'honestyHumility extraversion': 0.9, 'emotionality extraversion': -0.9,
    };
    const changed = withCorrelations(norm.correlations.map((c) => ({ ...c, r: impossible[`${c.a} ${c.b}`] ?? c.r })));
    assert.throws(draw({ norm: changed }), /norm "changed" are not positive definite/);
  });

  it('refuses a norm without every correlation, or of another inventory', () => {
    assert.throws(draw({ norm: withCorrelations(norm.correlations.slice(1)) }), /no correlation of honestyHumility and emotionality/);
    assert.throws(draw({ norm: MINI_IPIP_NORM_2011 }), /is of mini-ipip-20/);
  });

  it('refuses a count that is no count, and a list of sexes of another length', () => {
    assert.throws(draw({ n: 0 }), RangeError);
    for (const maxTries of [Number.POSITIVE_INFINITY, 0, 1.5]) assert.throws(draw({ maxTries }), /maxTries must be a whole number above 0/);
    assert.throws(draw({ n: 2, sex: ['female'] }), /sex has 1 entries for 2 profiles/);
  });

  it('refuses a sex it does not know, as a list read from a file may hold', () => {
    const read = (json: string) => JSON.parse(json) as ('female' | 'male' | undefined)[];
    assert.throws(draw({ n: 2, sex: read('["female", null]') }), /sex\[1\] must be 'female', 'male' or undefined, not null/);
    assert.throws(draw({ n: 1, sex: read('["Female"]') }), /sex\[0\] must be .*, not Female/);
  });
});
