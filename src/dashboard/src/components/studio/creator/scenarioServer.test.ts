/** What the browser records of a visitor's own scenario it reads from the server. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUNDED_ELSEWHERE } from './grounding.js';
import { catalogHolds, chooseScenario, keptFromServer, prepareScenario } from './scenarioServer.js';

const digest = `sha256:${'a'.repeat(64)}`;
const base = { id: 'harbour-evacuation', title: 'Harbour Evacuation', text: '{}', digest, now: 5_000 };
const row = { id: base.id, name: base.title, draft: false, prepared: true, preparedAt: '1970-01-01T00:00:02.000Z' };

test('a Studio preparation with no draft is prepared and not saved', () => {
  const kept = keptFromServer({ ...base, kind: 'studio', row });
  assert.equal(kept.saved, undefined);
  assert.deepEqual([kept.preparedDigest, kept.preparedAt, kept.preparedId, kept.editedAt], [digest, 2_000, base.id, 2_000]);
});

test('a preparation that read a brief or a link elsewhere says so, so this browser\'s empty fields do not match it', () => {
  assert.equal(keptFromServer({ ...base, kind: 'studio', row }).preparedGround, undefined);
  assert.equal(keptFromServer({ ...base, kind: 'studio', row: { ...row, grounded: true } }).preparedGround, GROUNDED_ELSEWHERE);
});

test('a draft is saved, at the time the server says it was', () => {
  const kept = keptFromServer({ ...base, kind: 'draft', row: { ...row, draft: true, savedAt: '1970-01-01T00:00:03.000Z' } });
  assert.deepEqual(kept.saved, { text: '{}', at: 3_000 });
  assert.equal(kept.preparedDigest, undefined);
  assert.equal(keptFromServer({ ...base, kind: 'draft' }).saved?.at, 5_000, 'with no time read, now');
});

test('a preparation opened from the server records the revision its row names, so a later one under the id is told from it', () => {
  assert.equal(keptFromServer({ ...base, kind: 'studio', revision: 'rev-1', row: { ...row, revision: 'rev-1' } }).preparedRevision, 'rev-1');
  assert.equal(keptFromServer({ ...base, kind: 'studio', row }).preparedRevision, undefined);
  assert.equal(keptFromServer({ ...base, kind: 'draft', row: { ...row, revision: 'rev-1' } }).preparedRevision, undefined, 'a draft records no preparation');
  // The id was prepared again between the file's answer and the list's: the file opens with no preparation recorded.
  const between = keptFromServer({ ...base, kind: 'studio', revision: 'rev-1', row: { ...row, revision: 'rev-2' } });
  assert.deepEqual([between.preparedDigest, between.preparedId, between.preparedRevision], [undefined, undefined, undefined]);
  assert.equal(between.text, base.text);
});

/** Runs `body` with fetch answering `answer` for every request, then puts fetch back. */
async function withFetch(answer: (url: string) => Response, body: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => answer(String(input))) as typeof fetch;
  try {
    await body();
  } finally {
    globalThis.fetch = real;
  }
}

test('only a built-in or a runnable file saved to disk counts as the scenario every visitor runs as it stands', async () => {
  // A scenario file in no catalog answers `file`: the pick of its id may open an older save of the visitor's own instead.
  for (const [kind, holds] of [['builtin', true], ['disk', true], ['file', false], ['studio', false], ['draft', false], ['compiled', false], [undefined, false]] as const) {
    await withFetch(() => Response.json({ id: base.id, kind, digest }), async () => {
      assert.equal(await catalogHolds(base.id, digest), holds, String(kind));
    });
  }
  await withFetch(() => Response.json({ id: base.id, kind: 'disk', digest: `sha256:${'b'.repeat(64)}` }), async () => {
    assert.equal(await catalogHolds(base.id, digest), false, 'another version');
  });
  await withFetch(() => new Response('{}', { status: 404 }), async () => {
    assert.equal(await catalogHolds(base.id, digest), false, 'no such scenario');
  });
});

test('the pick of a scenario names the version Run checked, and says when the id has another now', async () => {
  const sent: unknown[] = [];
  const real = globalThis.fetch;
  const answers = [
    Response.json({ active: base.id }),
    Response.json({ error: 'changed' }, { status: 409 }),
    Response.json({ error: 'Unknown scenario' }, { status: 400 }),
    Response.json({ active: base.id }),
  ];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return answers.shift()!;
  }) as typeof fetch;
  try {
    assert.equal(await chooseScenario(base.id, { revision: 'rev-1' }), 'chosen');
    assert.equal(await chooseScenario(base.id, { digest }), 'changed');
    assert.equal(await chooseScenario(base.id, { revision: undefined }), 'refused');
    assert.equal(await chooseScenario(base.id), 'chosen');
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(sent, [{ id: base.id, revision: 'rev-1' }, { id: base.id, digest }, { id: base.id }, { id: base.id }]);
});

test("a preparation's revision is read from its complete event", async () => {
  const stream = (complete: Record<string, unknown>) => new Response(`event: progress\ndata: {"hook":"progression","status":"done"}\n\nevent: complete\ndata: ${JSON.stringify(complete)}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
  await withFetch(() => stream({ id: base.id, revision: 'rev-2' }), async () => {
    assert.deepEqual(await prepareScenario({}, () => undefined, new AbortController().signal), { kind: 'prepared', id: base.id, searchSkipped: false, revision: 'rev-2' });
  });
  await withFetch(() => stream({ id: base.id }), async () => {
    assert.deepEqual(await prepareScenario({}, () => undefined, new AbortController().signal), { kind: 'prepared', id: base.id, searchSkipped: false, revision: undefined });
  });
});
