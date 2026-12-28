import test from 'node:test';
import assert from 'node:assert/strict';
import { forgetTabRun, keepTabRun, newRunToken, noteDroppedRun, readDroppedRun, readTabRun, tabRunHeader } from './tab-run.js';

/** One browser tab's session storage. */
function tabStorage() {
  const held = new Map<string, string>();
  const storage = {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => { held.set(key, value); },
    removeItem: (key: string) => { held.delete(key); },
  };
  return { held, storage: () => storage };
}
const blocked = () => { throw new Error('storage is blocked'); };
const TOKEN = 'a1_-'.repeat(11).slice(0, 43);

test('a token this page makes is 256 random bits as the server takes them', () => {
  const tokens = Array.from({ length: 50 }, () => newRunToken());
  for (const token of tokens) assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(new Set(tokens).size, tokens.length);
});

test('a tab keeps the run it started last, and sends its token for that run alone', () => {
  const { storage } = tabStorage();
  keepTabRun('run-1', TOKEN, storage);
  assert.deepEqual(readTabRun(storage), { runKey: 'run-1', runToken: TOKEN });
  assert.deepEqual(tabRunHeader('run-1', storage), { 'X-Paracosm-Run-Token': `run-1.${TOKEN}` });
  for (const other of ['run-2', '', null, undefined]) assert.deepEqual(tabRunHeader(other, storage), {});

  const next = newRunToken();
  keepTabRun('run-2', next, storage);
  assert.deepEqual(tabRunHeader('run-1', storage), {});
  assert.deepEqual(tabRunHeader('run-2', storage), { 'X-Paracosm-Run-Token': `run-2.${next}` });
});

test('a launch answered with no token, or with something that is not one, leaves the tab none', () => {
  for (const [runKey, runToken] of [['run-2', undefined], ['run-2', 'short'], ['run-2', `${TOKEN} `], [undefined, TOKEN], ['', TOKEN]]) {
    const { held, storage } = tabStorage();
    keepTabRun('run-1', TOKEN, storage);
    keepTabRun(runKey, runToken, storage);
    assert.equal(readTabRun(storage), null, JSON.stringify([runKey, runToken]));
    assert.equal(held.size, 0);
  }
});

test('a tab lets go of the run named, and of no other', () => {
  const { held, storage } = tabStorage();
  keepTabRun('run-1', TOKEN, storage);
  forgetTabRun('run-0', storage);
  assert.equal(readTabRun(storage)?.runKey, 'run-1', 'the end of another run is not its own');
  forgetTabRun('run-1', storage);
  assert.equal(held.size, 0);
});

test('storage that is blocked, or holds no run, reads as none', () => {
  keepTabRun('run-1', TOKEN, blocked);
  forgetTabRun('run-1', blocked);
  assert.equal(readTabRun(blocked), null);
  assert.deepEqual(tabRunHeader('run-1', blocked), {});
  for (const entry of ['', 'not json', 'null', '7', '{"runKey":"run-1"}', `{"runKey":7,"runToken":"${TOKEN}"}`]) {
    const { held, storage } = tabStorage();
    keepTabRun('run-1', TOKEN, storage);
    for (const key of held.keys()) held.set(key, entry);
    assert.equal(readTabRun(storage), null, entry);
  }
});

test('a tab keeps the key of the run it took off its page last, beside the run it started', () => {
  const { storage } = tabStorage();
  assert.equal(readDroppedRun(storage), null);
  keepTabRun('run-1', TOKEN, storage);
  noteDroppedRun('run-1', storage);
  noteDroppedRun('run-2', storage);
  assert.equal(readDroppedRun(storage), 'run-2');
  assert.equal(readTabRun(storage)?.runKey, 'run-1');
  noteDroppedRun('run-3', blocked);
  assert.equal(readDroppedRun(blocked), null);
});
