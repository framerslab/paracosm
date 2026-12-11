/**
 * Keeping a conversation in this browser and taking it away as text or a
 * Markdown file (docs/design/chat-redesign-2026-12-06, FEATURES.md feature 9).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEPT_CONVERSATIONS, conversationFileName, conversationFirstLine, conversationMarkdown, conversationText, keptName, readKept, writeKept,
  type ConversationHead, type KeptConversation, type KeptMessage,
} from './conversationKeep.js';

/** A storage that holds what it is given, as session storage does. */
function storageOf(initial: Record<string, string> = {}) {
  const held = new Map(Object.entries(initial));
  return {
    held,
    getItem: (name: string) => held.get(name) ?? null,
    setItem: (name: string, value: string) => void held.set(name, value),
    removeItem: (name: string) => void held.delete(name),
  };
}

const conversation = (key: string, at: number, messages: KeptMessage[] = [{ role: 'user', text: `Question of ${key}` }]): KeptConversation =>
  ({ key, at, conversation: `id-${key}`, startedAt: at - 1, messages });

test('a run\'s conversations are read back as they were written, the newest first', () => {
  const storage = storageOf();
  const answered: KeptMessage = {
    role: 'person', text: 'We ran the full cycle.', model: 'gpt-4o-mini', seconds: 2.1, tokens: 1204,
    sources: [{ id: 't2-crisis-1', turn: 2, year: 2043, kind: 'crisis', title: 'Perchlorate', words: 'A slow poison.', named: true }],
  };
  assert.equal(writeKept(storage, 'example', [conversation('a', 10), conversation('b', 30, [{ role: 'user', text: 'What happened?' }, answered])]), true);
  const read = readKept(storage, 'example');
  assert.deepEqual(read.map(entry => entry.key), ['b', 'a']);
  assert.deepEqual(read[0], conversation('b', 30, [{ role: 'user', text: 'What happened?' }, answered]));
  // Another run's conversations are another entry.
  assert.deepEqual(readKept(storage, 'saved-run'), []);
  assert.deepEqual([...storage.held.keys()], [keptName('example')]);
});

test('the latest 50 conversations of a run are kept and the oldest go first', () => {
  const storage = storageOf();
  const many = Array.from({ length: KEPT_CONVERSATIONS + 5 }, (_, index) => conversation(`c${index}`, index));
  writeKept(storage, 'example', many);
  const read = readKept(storage, 'example');
  assert.equal(read.length, KEPT_CONVERSATIONS);
  assert.equal(read[0].key, `c${KEPT_CONVERSATIONS + 4}`);
  assert.ok(!read.some(entry => entry.key === 'c0' || entry.key === 'c4'), 'the five oldest went');
  // With none to keep, the run's entry leaves storage.
  writeKept(storage, 'example', []);
  assert.equal(storage.held.size, 0);
});

test('storage that is full or off says so, and what it holds that is no conversation is left out', () => {
  const full = { setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => undefined };
  assert.equal(writeKept(full, 'example', [conversation('a', 1)]), false);
  assert.deepEqual(readKept({ getItem: () => { throw new Error('SecurityError'); } }, 'example'), []);
  assert.deepEqual(readKept(storageOf({ [keptName('example')]: 'not json' }), 'example'), []);
  assert.deepEqual(readKept(storageOf({ [keptName('example')]: '{"key":"a"}' }), 'example'), []);
  const mixed = JSON.stringify([null, { key: 'a' }, { key: 'b', at: 'soon', messages: [{ role: 'user', text: 'Kept.' }, { role: 'system', text: 'Not a message.' }, { role: 'person' }] }]);
  assert.deepEqual(readKept(storageOf({ [keptName('example')]: mixed }), 'example'), [{ key: 'b', at: 0, messages: [{ role: 'user', text: 'Kept.' }] }]);
});

test('a kept answer whose fields are of the wrong kind is read with those fields left out, never as something the tab cannot draw', () => {
  const stored = JSON.stringify([{
    key: 'b', at: 5, messages: [
      { role: 'user', text: 'What happened?' },
      // Records that are no list, a time that is no number, and a pairing with no thread.
      { role: 'person', text: 'Answer', sources: {}, seconds: 'soon', tokens: 12, stopped: 'yes', beside: { leader: 'Aria Chen' } },
      // One record without an id is passed over; the rest are read.
      { role: 'person', text: 'Second', sources: [{ turn: 2 }, { id: 't2-crisis-1', turn: 2, year: 2043, kind: 'crisis', title: 'Perchlorate', words: 'A slow poison.', named: true }], beside: { thread: 't', leader: 'Aria Chen', personId: 'p', at: 'x' } },
    ],
  }]);
  const [read] = readKept(storageOf({ [keptName('example')]: stored }), 'example');
  assert.deepEqual(read.messages, [
    { role: 'user', text: 'What happened?' },
    { role: 'person', text: 'Answer', sources: null, tokens: 12 },
    {
      role: 'person', text: 'Second',
      sources: [{ id: 't2-crisis-1', turn: 2, year: 2043, kind: 'crisis', title: 'Perchlorate', words: 'A slow poison.', named: true }],
      beside: { thread: 't', leader: 'Aria Chen', personId: 'p' },
    },
  ]);
});

const head: ConversationHead = {
  first: conversationFirstLine('Erik Lindqvist', 'Aria Chen', 'Mars Genesis'),
  run: 'Mars Genesis, the example run. 6 turns, 2035 to 2075.',
  name: 'Erik Lindqvist',
  who: "Senior Structural Engineer, Engineering · Aria Chen's colony · Simulated person",
  notice: "You are talking with simulated people. An AI model writes each answer from this person's record in the run.",
};
const talk: KeptMessage[] = [
  { role: 'user', text: 'What happened at turn 2?' },
  {
    role: 'person', text: 'We ran the full cycle anyway.',
    sources: [
      { id: 't2-crisis-1', turn: 2, year: 2043, kind: 'crisis', title: 'Perchlorate in the Water Loop', words: 'A slow poison.', named: true },
      { id: 't2-decision-1', turn: 2, year: 2043, kind: 'decision', title: 'Perchlorate in the Water Loop', words: 'Run the full cycle.', named: false },
      { id: 't5-reaction-1', turn: 5, year: 2067, kind: 'reaction', title: 'The Recall Knob', words: 'My body does not care.', named: true },
    ],
  },
  { role: 'user', text: 'And then?' },
  { role: 'person', text: 'Then the dose', stopped: true },
  { role: 'user', text: 'Anything else?' },
  { role: 'person', text: 'No.', sources: [{ id: 't6-crisis-1', turn: 6, year: 2075, kind: 'crisis', title: 'Legacy Assessment', words: 'A reckoning.', named: false }] },
];

test('a copied conversation opens on the line that says it is a simulated person\'s answers, then the run, the person, the notice and each answer with its events', () => {
  assert.equal(head.first, "A simulated person's answers, from Paracosm: Erik Lindqvist under Aria Chen, Mars Genesis.");
  assert.equal(conversationText(head, talk), [
    head.first,
    '',
    'Mars Genesis, the example run. 6 turns, 2035 to 2075.',
    "Erik Lindqvist: Senior Structural Engineer, Engineering · Aria Chen's colony · Simulated person",
    '',
    head.notice,
    '',
    'You: What happened at turn 2?',
    '',
    'Erik Lindqvist: We ran the full cycle anyway.',
    'Drew on 2 events:',
    '- Turn 2, 2043: Perchlorate in the Water Loop',
    '- Turn 5, 2067: The Recall Knob',
    '',
    'You: And then?',
    '',
    'Erik Lindqvist: Then the dose',
    'Stopped. The part that arrived is kept.',
    '',
    'You: Anything else?',
    '',
    'Erik Lindqvist: No.',
    'Drew on no event of this run.',
  ].join('\n'));
  // A conversation with nothing asked is its head alone.
  assert.equal(conversationText(head, []).split('\n')[0], head.first);
});

test('the downloaded file is Markdown that opens on the same line, and is named for the person and the run', () => {
  const file = conversationMarkdown(head, talk);
  assert.equal(file.split('\n')[0], head.first);
  assert.ok(file.includes('\n# Erik Lindqvist\n'));
  assert.ok(file.includes(`\n> ${head.notice}\n`));
  assert.ok(file.includes('\n**You:** What happened at turn 2?\n\n**Erik Lindqvist:** We ran the full cycle anyway.\n\nDrew on 2 events:\n- Turn 2, 2043: Perchlorate in the Water Loop\n- Turn 5, 2067: The Recall Knob\n'));
  assert.ok(file.endsWith('**Erik Lindqvist:** No.\n\nDrew on no event of this run.\n'));
  assert.equal(conversationFileName('Erik Lindqvist', 'Mars Genesis'), 'erik-lindqvist-mars-genesis.md');
  assert.equal(conversationFileName('Dr. Yuki Tanaka', 'Bjørn’s Café: Année 2'), 'dr-yuki-tanaka-bj-rn-s-cafe-annee-2.md');
  assert.equal(conversationFileName('', ''), 'conversation.md');
});

test('storage that refuses a write keeps no older copy of the run, so what was cleared since cannot come back', () => {
  const held = new Map<string, string>([['paracosm:chat:v1:example', '[{"key":"old"}]']]);
  const removed: string[] = [];
  const full = {
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem(name: string) {
      removed.push(name);
      held.delete(name);
    },
  };
  const took = writeKept(full, 'example', [{ key: 'a', at: 1, messages: [{ role: 'user', text: 'Hello?' }] }]);
  assert.equal(took, false);
  assert.deepEqual(removed, ['paracosm:chat:v1:example']);
  assert.equal(held.size, 0);
});
