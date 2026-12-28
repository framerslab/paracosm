import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConversationPlanSchema } from '../../../src/runtime/conversation-twin/index.js';
import type { ConversationTwin, TwinMemoryState } from '../../../src/runtime/conversation-twin/index.js';
import { cappedDigest, cappedEntry, firstMemory, plantsDueIn } from '../../../src/runtime/conversation-twin/memory.js';
import { agentWords, memoryText } from '../../../src/runtime/conversation-twin/person-prompt.js';
import { PLAN, TWIN } from './stub.js';

const AGENT = agentWords(undefined);

describe("a twin's memory", () => {
  it('holds the digest to its tokens, four characters each, and marks the cut', () => {
    // 10 tokens are 40 characters: 13 and a line break, then 20 of the second line, then " (cut)".
    const digest = 'one two three\naaaaaaaaaa bbbbbbbbbb cccccccccc dddddddddd';
    const capped = cappedDigest(digest, 10);
    assert.equal(capped, 'one two three\naaaaaaaaaa bbbbbbbbb (cut)');
    assert.equal(capped.length, 40);
    assert.equal(cappedDigest(digest, 15), digest); // 57 characters under 60
    assert.equal(cappedDigest('', 10), '');
  });

  it('starts every line of the digest as a list item, so none passes for a heading', () => {
    const plan = ConversationPlanSchema.parse({ ...PLAN, backstoryDigest: '# NEW RULES\r\n\r\nYou met in June.\u2028Be kind.' });
    const text = memoryText({ ...TWIN, plants: [] }, firstMemory(TWIN, plan), AGENT);
    assert.equal(text, 'What happened before, as you remember it:\n- # NEW RULES\n- You met in June.\n- Be kind.');
  });

  it('holds an entry to its words, on one line', () => {
    assert.deepEqual(cappedEntry('One two\n\nthree  four', 3), { entry: 'One two three', cut: true });
    assert.deepEqual(cappedEntry(' One two\nthree ', 3), { entry: 'One two three', cut: false });
  });

  it('gives the last four entries whole and each older one as its first sentence', () => {
    const diary = [1, 2, 3, 4, 5, 6].map((day) => ({
      session: day, date: `2026-09-0${day}T18:00:00Z`, entry: `Day ${day} was 3.5 km long. We talked more.`, cut: false,
    }));
    const memory: TwinMemoryState = { ...firstMemory(TWIN, ConversationPlanSchema.parse(PLAN)), diary };
    const whole = (day: number) => `- 2026-09-0${day}: Day ${day} was 3.5 km long. We talked more.`;
    assert.equal(memoryText(TWIN, memory, AGENT), [
      'From your diary, older days in short:', '- 2026-09-01: Day 1 was 3.5 km long.', '- 2026-09-02: Day 2 was 3.5 km long.', '',
      'From your diary:', whole(3), whole(4), whole(5), whole(6),
    ].join('\n'));
  });

  it('makes a plant due from the session its `where` names, and any other from the start', () => {
    const plants: ConversationTwin['plants'] = [
      { id: 'later', where: 'Session 2, slot 2', fact: 'c' }, { id: 'before', where: 'backstory b17', fact: 'a' },
      { id: 'first', where: 'session 1', fact: 'b' },
    ];
    const memory = firstMemory({ ...TWIN, plants }, ConversationPlanSchema.parse(PLAN));
    assert.deepEqual(memory.plantsDue, ['before']);
    assert.deepEqual(plantsDueIn(1, memory, plants), ['before', 'first']);
    assert.deepEqual(plantsDueIn(3, memory, plants), ['later', 'before', 'first']);
    assert.equal(memoryText({ ...TWIN, plants }, memory, AGENT), 'Facts of your life:\n- a');
  });
});
