import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { z } from 'zod';
import {
  ConversationPlanSchema,
  ConversationTwinSchema,
  IPIP_HEXACO_NORM_2007,
  conversationTwinFromSubject,
  strikesFromPatience,
} from '../../../src/engine/conversation-twin/index.js';
import type {
  ConversationPlanInput,
  ConversationTwin,
  ConversationTwinExtras,
} from '../../../src/engine/conversation-twin/index.js';
import { SubjectConfigSchema, type SubjectConfig } from '../../../src/engine/schema/index.js';

/** What a schema refuses in a value, one line a fault, each led by the field's path. */
function refusals(schema: z.ZodType, value: unknown): string[] {
  const parsed = schema.safeParse(value);
  return parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
}

const SUBJECT: SubjectConfig = {
  id: 'u-07',
  name: 'Dalia',
  profile: { work: 'night-shift lab technician' },
  signals: [{ label: 'weekly runs', value: 2, unit: 'runs', recordedAt: '2026-08-30T08:00:00Z' }],
  markers: [{ id: 'm1', category: 'health', value: 'old knee injury' }],
  personality: { honestyHumility: 0.55, emotionality: 0.78, agreeableness: 0.28 },
  conditions: ['works nights, so chats late'],
};

const TWIN: ConversationTwin = {
  id: 'u-07',
  subject: SUBJECT,
  traitScale: {
    kind: 'percentile',
    instrument: 'ipip-hexaco-240',
    norm: IPIP_HEXACO_NORM_2007.id,
    draw: { seed: 'pool-a', index: 7 },
  },
  facets: { patience: 0.22 },
  style: { length: 'terse', register: 'casual', directness: 'blunt', emoji: false, typos: 'light', words: [6, 30] },
  goals: { longTerm: 'run a 10k without knee pain', bySession: ['plan this week', 'talk about the race'] },
  values: ['being remembered', 'plain answers'],
  patience: { strikes: 3, from: 'facets.patience' },
  plants: [{ id: 'sister', where: 'session 1', fact: 'her sister Mara lives in Leeds', gold: 'Leeds' }],
  contradictionPhrases: { sister: ['my sister in York'] },
};

const EXTRAS: ConversationTwinExtras = {
  traitScale: TWIN.traitScale,
  style: TWIN.style,
  goals: TWIN.goals,
  values: TWIN.values,
};

describe('strikesFromPatience', () => {
  it('gives each band its count, each bound to the band below it', () => {
    const table = [0, 0.15, 0.1501, 0.3, 0.3001, 0.7, 0.7001, 1].map(strikesFromPatience);
    assert.deepEqual(table, [2, 2, 3, 3, 4, 4, 5, 5]);
  });

  it('refuses what is no percentile', () => {
    for (const value of [-0.01, 1.01, Number.NaN]) assert.throws(() => strikesFromPatience(value), RangeError);
  });
});

describe('ConversationTwinSchema', () => {
  it("takes a SubjectConfig as a twin's subject, unchanged", () => {
    assert.deepEqual(SubjectConfigSchema.parse(SUBJECT), SUBJECT);
    assert.deepEqual(ConversationTwinSchema.parse(TWIN), TWIN);
  });

  it('refuses a twin without traitScale', () => {
    const { traitScale: _traitScale, ...rest } = TWIN;
    const [fault, ...others] = refusals(ConversationTwinSchema, rest);
    assert.match(fault ?? '', /^traitScale: /);
    assert.deepEqual(others, []);
  });

  it('refuses a strike count other than the one its patience gives', () => {
    assert.deepEqual(
      refusals(ConversationTwinSchema, { ...TWIN, patience: { strikes: 5, from: 'facets.patience' } }),
      ['patience.strikes: must equal 3 for facets.patience 0.22'],
    );
    // No percentile counts as the middle of the norm, which is four strikes.
    assert.deepEqual(
      refusals(ConversationTwinSchema, { ...TWIN, facets: {} }),
      ['patience.strikes: must equal 4 for facets.patience left out, which counts as 0.5'],
    );
    assert.deepEqual(
      refusals(ConversationTwinSchema, { ...TWIN, facets: {}, patience: { strikes: 4, from: 'facets.patience' } }),
      [],
    );
  });

  const refused: Record<string, Partial<Record<keyof ConversationTwin, unknown>>> = {
    'traitScale.kind': { traitScale: { ...TWIN.traitScale, kind: 'raw' } },
    'subject.name': { subject: { id: 'u-07' } },
    'subject.personality.agreeableness': { subject: { ...SUBJECT, personality: { agreeableness: 3.5 } } },
    'facets.patience': { facets: { patience: 22 } },
    'style.words': { style: { ...TWIN.style, words: [30, 6] } },
    values: { values: ['being remembered'] },
    'plants.1.id': { plants: [TWIN.plants[0], TWIN.plants[0]] },
    'contradictionPhrases.brother': { contradictionPhrases: { brother: ['my brother'] } },
  };
  for (const [path, change] of Object.entries(refused)) {
    it(`names the path ${path}`, () => {
      assert.deepEqual(
        refusals(ConversationTwinSchema, { ...TWIN, ...change }).map((fault) => fault.split(': ')[0]),
        [path],
      );
    });
  }

  it('keeps a trait outside the six axes, whatever its scale', () => {
    const subject = { ...SUBJECT, personality: { agreeableness: 0.28, riskTolerance: 7 } };
    assert.deepEqual(ConversationTwinSchema.parse({ ...TWIN, subject }).subject, subject);
  });
});

describe('conversationTwinFromSubject', () => {
  const cookbook = JSON.parse(
    readFileSync(new URL('../../../output/cookbook/06-input-digital-twin.json', import.meta.url), 'utf-8'),
  ) as { subject: SubjectConfig };

  it("makes a twin of the cookbook's digital-twin subject and leaves the subject as it was", () => {
    const twin = conversationTwinFromSubject(cookbook.subject, EXTRAS);
    assert.deepEqual(twin.subject, cookbook.subject);
    assert.equal(twin.id, cookbook.subject.id);
    assert.deepEqual(twin.patience, { strikes: 4, from: 'facets.patience' });
    assert.deepEqual([twin.facets, twin.plants, twin.contradictionPhrases], [{}, [], {}]);
    assert.deepEqual(ConversationTwinSchema.parse(JSON.parse(JSON.stringify(twin))), twin);
  });

  it('keeps a subject field the schema does not know, for a run to name', () => {
    const misspelled = { ...SUBJECT, condtions: ['deaf in one ear'] };
    assert.deepEqual(conversationTwinFromSubject(misspelled, EXTRAS).subject, misspelled);
  });

  it('reads the strike count from the patience it is given', () => {
    const twin = conversationTwinFromSubject(SUBJECT, { ...EXTRAS, id: 'other', facets: { patience: 0.1 } });
    assert.equal(twin.id, 'other');
    assert.equal(twin.patience.strikes, 2);
  });

  it('refuses only the fields a twin needs and the subject has no place for', () => {
    assert.throws(
      () => conversationTwinFromSubject(cookbook.subject, {} as ConversationTwinExtras),
      (error: z.ZodError) => {
        assert.deepEqual(error.issues.map((issue) => issue.path.join('.')).sort(), ['goals', 'style', 'traitScale', 'values']);
        return true;
      },
    );
    assert.throws(
      () => conversationTwinFromSubject(SUBJECT, { ...EXTRAS, facets: { patience: 22 } }),
      (error: z.ZodError) => {
        assert.deepEqual(error.issues.map((issue) => issue.path.join('.')), ['facets.patience']);
        return true;
      },
    );
  });
});

describe('ConversationPlanSchema', () => {
  const PLAN: ConversationPlanInput = {
    sessions: [
      { index: 1, date: '2026-09-28', daysSince: 0, goal: 'plan this week', mood: 'tired after a night shift' },
      {
        index: 2, date: '2026-10-01T19:30:00+01:00', daysSince: 3, goal: 'move a run', mood: 'well rested',
        anchors: [{ slot: 2, text: 'My sister Mara is visiting.' }, { slot: 6, text: 'Where does my sister live?' }],
      },
    ],
  };
  const [first, second] = PLAN.sessions;

  it('fills in the limits', () => {
    const { sessions, ...limits } = ConversationPlanSchema.parse(PLAN);
    assert.deepEqual(sessions, PLAN.sessions);
    assert.deepEqual(limits, {
      maxSlots: 12, minSlotBeforeLeave: 5, goalCloseFrom: 11, digestTokens: 800, diaryWords: 150,
    });
    assert.equal(ConversationPlanSchema.parse({ ...PLAN, maxSlots: 8 }).maxSlots, 8);
  });

  it('takes two sessions of one day, numbers that are passed over and a rule no slot reaches', () => {
    const later = { ...second, index: 7, date: '2026-10-01T21:00:00+01:00', daysSince: 0 };
    const plan = ConversationPlanSchema.parse({ sessions: [first, second, later], maxSlots: 8 });
    assert.deepEqual(plan.sessions.map((session) => session.index), [1, 2, 7]);
    const day = { ...first, anchors: [] };
    assert.deepEqual(refusals(ConversationPlanSchema, { sessions: [day, { ...day, index: 2 }] }), []);
  });

  const refused: Record<string, unknown> = {
    'sessions: ': { sessions: [] },
    'sessions.0.date: ': { sessions: [{ ...first, date: '28 September' }] },
    'sessions.1.index: must be above 1': { sessions: [first, { ...second, index: 1 }] },
    'sessions.1.date: is before 2026-09-28': { sessions: [first, { ...second, date: '2026-09-27' }] },
    // One day, later first: 20:00 and then 10:00.
    'sessions.1.date: is not after 2026-10-01T20:00:00+01:00': {
      sessions: [{ ...second, index: 1, anchors: [], date: '2026-10-01T20:00:00+01:00' }, { ...second, date: '2026-10-01T10:00:00+01:00', daysSince: 0 }],
    },
    // 28, 29, 30 September, 1 October: three days on.
    'sessions.1.daysSince: must equal 3': { sessions: [first, { ...second, daysSince: 4 }] },
    'sessions.1.anchors.1.slot: must be at most 5': { ...PLAN, maxSlots: 5 },
    'sessions.1.anchors.1.slot: slot 2 has': {
      sessions: [first, { ...second, anchors: [{ slot: 2, text: 'a' }, { slot: 2, text: 'b' }] }],
    },
  };
  for (const [fault, plan] of Object.entries(refused)) {
    it(`refuses a plan with "${fault.trim()}"`, () => {
      const faults = refusals(ConversationPlanSchema, plan);
      assert.equal(faults.length, 1, faults.join('; '));
      assert.ok(faults[0].startsWith(fault), faults[0]);
    });
  }
});
