/**
 * A finished digital twin as the dashboard keeps and reopens it: which run
 * is a twin's, what its file is, and when a load of the page opens the
 * saved twin again.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEPT_TWIN_KEY, RUNNING_TWIN_KEY, TWIN_FILE_KIND, entryTwinHref, forgetDeletedTwin, forgetKeptTwin, forgetRunningTwin, isTwinRunFile,
  keepRunningTwin, keepTwinForReload, keptTwinReloadHref, noteTwinOnEntry, readRunningTwin, twinArtifactOf, twinFileName, twinFileRefused, twinNamesOf, twinNamesOfFile, twinScenarioStamp, twinWords,
} from './keptTwin.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';

const twin = {
  metadata: { runId: 'twin-1' },
  subject: { id: 'patient-maria-2026', name: 'Maria Chen' },
  intervention: { id: 'glp1-12wk-protocol', name: 'Semaglutide', description: 'A 12-week protocol.' },
} as unknown as RunArtifact;
/** The same subject's run with no change: its artifact records the subject alone. */
const { intervention: _change, ...unchanged } = twin;
const baseline = { ...unchanged, metadata: { runId: 'twin-2' } } as unknown as RunArtifact;
const simulation = { metadata: { runId: 'sim-1' } };

/** Session storage as a tab holds it. */
function tab(initial: Record<string, string> = {}) {
  const held = new Map(Object.entries(initial));
  return {
    held,
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => { held.set(key, value); },
    removeItem: (key: string) => { held.delete(key); },
  };
}

test('a run is a twin\'s when one of its results holds an artifact with a subject, and an intervention or none', () => {
  assert.equal(twinArtifactOf([{ leader: 'Evaluator', artifact: twin }]), twin);
  assert.equal(twinArtifactOf([{ leader: 'Evaluator', artifact: baseline }]), baseline);
  assert.equal(twinArtifactOf([{ leader: 'Aria', artifact: simulation }, { leader: 'Evaluator', artifact: twin }]), twin);
  for (const results of [
    [], null, undefined,
    [{ leader: 'Aria', artifact: simulation }],
    [{ leader: 'Aria' }],
    [{ leader: 'Aria', artifact: { intervention: twin.intervention } }],
    [{ leader: 'Aria', artifact: { subject: twin.subject, intervention: 'Semaglutide' } }],
    [{ leader: 'Aria', artifact: { subject: 'Maria', intervention: 'Semaglutide' } }],
    ['not a result', 4, null],
  ]) {
    assert.equal(twinArtifactOf(results as unknown[] | null | undefined), null, JSON.stringify(results));
  }
});

test('a twin is named by its subject and its change', () => {
  assert.deepEqual(twinNamesOf(twin), { subject: 'Maria Chen', intervention: 'Semaglutide' });
  assert.equal(twinWords({ subject: 'Maria Chen', intervention: 'Semaglutide' }), 'Maria Chen, Semaglutide');
  assert.equal(twinWords({ subject: 'Maria Chen', intervention: '' }), 'Maria Chen');
  assert.equal(twinNamesOf(null), null);
  assert.equal(twinNamesOf({ ...twin, subject: { id: 's' }, intervention: { id: 'i' } } as unknown as RunArtifact), null);
});

test('a twin run with no change is named by its subject and by that, and its file opens as a twin\'s', () => {
  assert.deepEqual(twinNamesOf(baseline), { subject: 'Maria Chen', intervention: null });
  assert.equal(twinWords({ subject: 'Maria Chen', intervention: null }), 'Maria Chen, no change');
  // A change the visitor named with spaces alone is a change with no name, not a run with none.
  assert.equal(twinWords({ subject: 'Maria Chen', intervention: '' }), 'Maria Chen');
  const file = { events: [{ type: 'turn_done' }], results: [{ leader: 'Evaluator', artifact: baseline }] };
  assert.equal(isTwinRunFile(file), true);
  assert.deepEqual(twinNamesOfFile(file), { subject: 'Maria Chen', intervention: null });
  assert.equal(twinFileRefused('maria.json', { ...file, kind: TWIN_FILE_KIND }), null, 'its view can draw it');
  assert.equal(twinFileName(baseline, 21), 'digital-twin-maria-chen-no-change-21events.json');
});

test('a run file is a twin\'s by its mark or by what its results hold', () => {
  const file = { kind: TWIN_FILE_KIND, events: [{ type: 'turn_done' }], results: [{ leader: 'Evaluator', artifact: twin }], schemaVersion: 3 };
  assert.equal(isTwinRunFile(file), true);
  assert.equal(isTwinRunFile({ ...file, kind: undefined }), true, 'a file whose mark was taken out');
  assert.equal(isTwinRunFile({ kind: TWIN_FILE_KIND, events: [] }), true);
  assert.equal(isTwinRunFile({ events: [{ type: 'turn_done' }], results: [{ leader: 'Aria', artifact: simulation }] }), false);
  assert.equal(isTwinRunFile([file]), false);
  assert.equal(isTwinRunFile(null), false);
  assert.deepEqual(twinNamesOfFile(file), { subject: 'Maria Chen', intervention: 'Semaglutide' });
  assert.equal(twinNamesOfFile({ kind: TWIN_FILE_KIND, events: [] }), null);
});

test('a file marked a twin\'s that holds no twin\'s result is refused by its name, and any other file is not', () => {
  const marked = { kind: TWIN_FILE_KIND, events: [{ type: 'turn_done' }] };
  const words = 'maria.json is marked as a digital twin’s saved run, and it holds no twin’s result to open.';
  assert.equal(twinFileRefused('maria.json', marked), words, 'no results');
  assert.equal(twinFileRefused('maria.json', { ...marked, results: [] }), words, 'no result');
  assert.equal(twinFileRefused('maria.json', { ...marked, results: [{ leader: 'Evaluator', artifact: simulation }] }), words, 'a Simulation\'s result');
  assert.equal(twinFileRefused('maria.json', { ...marked, results: [{ leader: 'Evaluator', artifact: twin }] }), null);
  assert.equal(twinFileRefused('run.json', { events: marked.events, results: [] }), null, 'a Simulation\'s file');
  assert.equal(twinFileRefused('run.json', null), null);
});

test('a twin\'s file whose result its view cannot draw is refused by its name, marked or not', () => {
  const file = (artifact: Record<string, unknown>) => ({ events: [{ type: 'turn_done' }], results: [{ leader: 'Evaluator', artifact: { ...twin, ...artifact } }] });
  const words = 'maria.json holds a digital twin’s result that cannot be read.';
  for (const artifact of [
    { trajectory: { timepoints: { 0: {} } } },
    { trajectory: { timepoints: [null] } },
    { trajectory: { timepoints: [{ label: { turn: 1 } }] } },
    { subject: { name: { first: 'Maria' } } },
    { subject: { name: 'Maria Chen', signals: 'HRV' } },
    { subject: { name: 'Maria Chen', signals: [null] } },
    { intervention: { name: 'Semaglutide', duration: { value: {}, unit: 'weeks' } } },
    { metadata: { runId: 7 } },
    { metadata: { runId: 'twin-1', scenario: { id: 't2d', name: ['T2D'] } } },
  ]) {
    assert.equal(twinFileRefused('maria.json', file(artifact)), words, JSON.stringify(artifact));
    assert.equal(twinFileRefused('maria.json', { ...file(artifact), kind: TWIN_FILE_KIND }), words, JSON.stringify(artifact));
  }
  for (const artifact of [
    {},
    { trajectory: null, metadata: null },
    { trajectory: { timeUnit: { singular: 'week', plural: 'weeks' }, timepoints: [{ time: 4, label: 'Week 4', worldSnapshot: { metrics: { hba1c: 7.6 } } }] } },
    { subject: { id: 's', name: 'Maria Chen', signals: [{ label: 'HRV', value: 42, unit: 'ms' }] },
      intervention: { id: 'i', name: 'Semaglutide', description: 'A protocol.', duration: { value: 12, unit: 'weeks' } } },
  ]) assert.equal(twinFileRefused('maria.json', file(artifact)), null, JSON.stringify(artifact));
});

test('a twin\'s file is stamped with the scenario its artifact ran in', () => {
  const ran = (scenario: unknown) => ({ ...twin, metadata: { runId: 'twin-1', scenario } }) as unknown as RunArtifact;
  assert.deepEqual(twinScenarioStamp(ran({ id: 't2d-glp1-protocol', name: 'T2D + GLP-1 Care', version: '1.2.0', sourceDigest: 'sha256:ab' })),
    { id: 't2d-glp1-protocol', version: '1.2.0', shortName: 'T2D + GLP-1 Care', sourceDigest: 'sha256:ab' });
  assert.deepEqual(twinScenarioStamp(ran({ id: 't2d-glp1-protocol' })), { id: 't2d-glp1-protocol', version: '', shortName: 't2d-glp1-protocol' });
  assert.equal(twinScenarioStamp(twin), null, 'an artifact that names no scenario');
});

test('a twin\'s file is named by its subject and its count of events', () => {
  assert.equal(twinFileName(twin, 21), 'digital-twin-maria-chen-21events.json');
  assert.equal(twinFileName({ ...twin, subject: { id: 'persona-dana', name: '  ' } } as unknown as RunArtifact, 3), 'digital-twin-persona-dana-3events.json');
  assert.equal(twinFileName({ ...twin, subject: undefined } as unknown as RunArtifact, 3), 'digital-twin-3events.json');
  assert.equal(twinFileName({ ...twin, subject: { id: 42 } } as unknown as RunArtifact, 3), 'digital-twin-42-3events.json');
  assert.equal(twinFileName({ ...twin, subject: { id: 's', name: `${'A very long name '.repeat(5)}` } } as unknown as RunArtifact, 3).length <= 'digital-twin--3events.json'.length + 40, true);
  assert.doesNotMatch(twinFileName({ ...twin, subject: { id: 's', name: '../../etc/passwd' } } as unknown as RunArtifact, 1), /[/\\.]{2}|\//);
});

test('a reload of the tab that holds a saved twin opens it by its saved run\'s address, once', () => {
  const id = '6f1c2f4e-0d0b-4f5e-9d6f-7a1c0e2b3d4a';
  const storage = tab();
  keepTwinForReload(id, storage);
  assert.equal(storage.held.get(KEPT_TWIN_KEY), id);
  assert.equal(keptTwinReloadHref('https://example.test/sim?tab=sim', 'reload', storage), `https://example.test/sim?tab=sim&replay=${id}`);
  assert.equal(storage.held.has(KEPT_TWIN_KEY), false, 'the note is spent: the address says what the page shows');
  assert.equal(keptTwinReloadHref('https://example.test/sim?tab=sim', 'reload', storage), null);
});

test('a step back or forward to the page opens the saved twin too, and any other load leaves it to Library', () => {
  const id = 'saved-twin-1';
  assert.equal(keptTwinReloadHref('https://example.test/sim?tab=library', 'back_forward', tab({ [KEPT_TWIN_KEY]: id })), `https://example.test/sim?tab=library&replay=${id}`);
  for (const navigation of ['navigate', 'prerender', undefined]) {
    const storage = tab({ [KEPT_TWIN_KEY]: id });
    assert.equal(keptTwinReloadHref('https://example.test/sim?tab=sim', navigation, storage), null, String(navigation));
    assert.equal(storage.held.has(KEPT_TWIN_KEY), false, 'the note does not outlast the load');
  }
});

test('an address that names a saved run, a file or a run to start is left as it is', () => {
  const id = 'saved-twin-1';
  for (const href of [
    'https://example.test/sim?tab=sim&replay=another-run',
    'https://example.test/sim?load=https%3A%2F%2Fexample.test%2Frun.json',
    'https://example.test/sim?start=1',
  ]) {
    assert.equal(keptTwinReloadHref(href, 'reload', tab({ [KEPT_TWIN_KEY]: id })), null, href);
  }
});

test('an id that is not a saved run\'s is neither kept nor put in an address', () => {
  const storage = tab();
  keepTwinForReload('<script>', storage);
  assert.equal(storage.held.has(KEPT_TWIN_KEY), false);
  assert.equal(keptTwinReloadHref('https://example.test/sim', 'reload', tab({ [KEPT_TWIN_KEY]: 'a b&replay=x' })), null);
});

test('the note goes with the saved run it names when that run is deleted, and with no other', () => {
  const storage = tab({ [KEPT_TWIN_KEY]: 'saved-twin-1' });
  forgetDeletedTwin('another-run', storage);
  assert.equal(storage.held.get(KEPT_TWIN_KEY), 'saved-twin-1');
  forgetDeletedTwin('saved-twin-1', storage);
  assert.equal(storage.held.has(KEPT_TWIN_KEY), false);
  assert.doesNotThrow(() => forgetDeletedTwin('saved-twin-1', null));
});

test('the note goes when the result leaves the page, and a tab with no storage keeps none', () => {
  const storage = tab({ [KEPT_TWIN_KEY]: 'saved-twin-1' });
  forgetKeptTwin(storage);
  assert.equal(storage.held.has(KEPT_TWIN_KEY), false);
  assert.doesNotThrow(() => keepTwinForReload('saved-twin-1', null));
  assert.doesNotThrow(() => forgetKeptTwin(null));
  assert.equal(keptTwinReloadHref('https://example.test/sim', 'reload', null), null);
  const refusing = { getItem: () => { throw new Error('refused'); }, removeItem: () => {}, setItem: () => { throw new Error('refused'); } };
  assert.doesNotThrow(() => keepTwinForReload('saved-twin-1', refusing));
  assert.equal(keptTwinReloadHref('https://example.test/sim', 'reload', refusing), null);
});

test('a page loaded again while its twin runs takes the twin up, by the token its tab holds of that run', () => {
  const page = 'https://paracosm.example/sim?tab=sim';
  const running = {
    runKey: 'twin-run-0001', payer: 'own' as const, startedAt: 1_800_000_000_000,
    subject: { id: 'dana', name: 'Dana Okafor', profile: { age: 31 } },
    intervention: {
      id: 'setup', name: 'Three-step setup', description: 'Three questions.', duration: { value: 3, unit: 'days' },
      run: { world: 'First Week With a Tool', worldId: 'product-first-week', decider: 'Rosa', turns: 3, lasts: '3 turns cover 4 days.' },
    },
  };
  const storage = tab();
  keepRunningTwin(running, storage);
  assert.deepEqual(readRunningTwin(page, 'twin-run-0001', storage), running);
  // A run with no change goes on beside the saved run it was started from; what is no saved run's id is left out.
  keepRunningTwin({ ...running, baselineOf: 'saved-twin-1' }, storage);
  assert.equal(readRunningTwin(page, 'twin-run-0001', storage)?.baselineOf, 'saved-twin-1');
  keepRunningTwin({ ...running, baselineOf: 'a b&replay=x' }, storage);
  assert.deepEqual(readRunningTwin(page, 'twin-run-0001', storage), running);
  // One that failed is kept with why, and a reason that is none leaves it a running one.
  const failed = { ...running, failure: { cause: 'the model provider ran out of credits.', again: false, providerError: { kind: 'quota', provider: 'openai' } } };
  keepRunningTwin(failed, storage);
  assert.deepEqual(readRunningTwin(page, 'twin-run-0001', storage), failed);
  const unsaid = tab({ [RUNNING_TWIN_KEY]: JSON.stringify({ ...running, failure: { again: true } }) });
  assert.deepEqual(readRunningTwin(page, 'twin-run-0001', unsaid), running);
  // Another run's token, none, and an address that opens a run of its own leave it.
  assert.equal(readRunningTwin(page, 'another-run-0001', storage), null);
  assert.equal(readRunningTwin(page, null, storage), null);
  for (const own of ['&replay=saved-run-0001', '&load=https://example.com/run.json', '&start=1']) {
    assert.equal(readRunningTwin(`${page}${own}`, 'twin-run-0001', storage), null, own);
  }
  forgetRunningTwin(storage);
  assert.equal(readRunningTwin(page, 'twin-run-0001', storage), null);
  // A note that is not whole, or not one, is no twin.
  for (const broken of ['{', 'null', '[]', '{"runKey":"twin-run-0001"}', '{"runKey":"twin-run-0001","subject":{"id":"s"},"intervention":{"id":"i","name":"n"}}']) {
    assert.equal(readRunningTwin(page, 'twin-run-0001', tab({ [RUNNING_TWIN_KEY]: broken })), null, broken);
  }
});

test('a history entry notes the saved run of the Result it showed, beside what else it holds, and opens it by that run\'s address', () => {
  const entry = {
    state: { person: 'p1' } as unknown,
    replaceState(state: unknown) { this.state = state; },
  };
  const href = 'https://paracosm.test/sim?tab=sim';
  assert.equal(entryTwinHref(href, entry.state), null);
  noteTwinOnEntry('saved-1', entry);
  assert.equal(entryTwinHref(href, entry.state), `${href}&replay=saved-1`);
  assert.equal(entryTwinHref(`${href}&replay=saved-2`, entry.state), null, 'an entry that names a run keeps it');
  noteTwinOnEntry(null, entry);
  assert.deepEqual(entry.state, { person: 'p1' });
  assert.equal(entryTwinHref(href, null), null);
});
