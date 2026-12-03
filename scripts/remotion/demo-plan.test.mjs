import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FPS, chaptersVtt, planCut } from './demo-plan.mjs';

const mars = JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8'));

test('both cuts end the landing what-if before the dashboard starts loading', () => {
  const record = {
    scenario: mars.labels.name,
    whatIf: mars.labels.tagline,
    segments: [
      { id: 'whatif', kind: 'show', ok: true, start: 3_200, visibleUntil: 7_000, end: 7_500 },
      { id: 'load-run', kind: 'cut', ok: true, start: 7_500, end: 10_800 },
      { id: 'run', kind: 'show', ok: true, start: 10_800, end: 16_000 },
    ],
  };
  for (const cut of ['full', 'hero']) {
    const { pieces } = planCut(record, cut);
    assert.equal(pieces.find(({ id }) => id === 'whatif').srcEnd, 7);
    assert.equal(pieces.find(({ id }) => id === 'run').srcStart, 10.8);
    assert.ok(!pieces.some(({ id }) => id === 'load-run'));
  }
});

test('the entry point can start without a duplicate module binding', () => {
  const recorder = fileURLToPath(new URL('./record-demo.mjs', import.meta.url));
  const result = spawnSync(process.execPath, ['--check', recorder], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('a live Mars recording fits the cut limits and lists each component once', () => {
  const durations = {
    whatif: 7500, write: 6800, compile: 180000, read: 9200,
    run: 11500, start: 3100, 'watch-live': 440000, watch: 14600,
    grid: 9600, verdict: 13000, reports: 18700, fork: 6400, save: 5300,
  };
  let clock = 0;
  const segments = Object.entries(durations).map(([id, ms]) => {
    const kind = id === 'compile' || id === 'watch-live' ? 'wait' : 'show';
    const start = clock;
    clock += ms;
    return { id, kind, ok: true, start, end: clock };
  });
  const record = { mode: 'live', scenario: mars.labels.name, whatIf: mars.labels.tagline, segments };
  const full = planCut(record, 'full');
  const hero = planCut(record, 'hero');
  assert.ok(full.totalFrames <= 60 * FPS);
  assert.ok(hero.totalFrames <= 30 * FPS);
  assert.ok(full.titleFrames + full.endFrames <= 4 * FPS);
  assert.ok(full.pieces.find(({ id }) => id === 'watch-live').speed >= 16);
  assert.deepEqual(full.chapters.map(({ text }) => text), [
    'What-if', 'Write your own', 'Compile', 'Run', 'Watch', 'Reports', 'Fork', 'Replay',
  ]);
  assert.equal(full.chapters[0].start, full.titleFrames);
  assert.equal(full.chapters.at(-1).end, full.totalFrames - full.endFrames);
  assert.match(chaptersVtt(full), /Watch\n/);
});

test('a refused Mars compile keeps only the marked progress before the ready-scenario run', () => {
  const record = {
    mode: 'live', scenario: mars.labels.name, whatIf: mars.labels.tagline,
    segments: [
      { id: 'compile', kind: 'wait', ok: false, start: 3_000, visibleUntil: 7_000, end: 99_000 },
      { id: 'read', kind: 'show', ok: false, start: 99_000, end: 99_000 },
      { id: 'run', kind: 'show', ok: true, start: 101_000, end: 105_000 },
    ],
  };
  const cut = planCut(record, 'full');
  assert.deepEqual(cut.chapters.map(({ text }) => text), ['Compile', 'Run']);
  assert.equal(cut.pieces[0].caption, 'Press Compile to build a scenario from the brief.');
  assert.equal(cut.pieces[0].srcEnd, 7);
  assert.equal(cut.pieces[1].srcStart, 101);
});

test('the media checker rejects a live Mars cut with a Watch chapter but missing footage', (t) => {
  const dist = mkdtempSync(path.join(tmpdir(), 'paracosm-demo-check-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  const record = {
    mode: 'live',
    scenario: mars.labels.name,
    forkLeaderSelected: true,
    segments: [
      { id: 'start', kind: 'show', ok: true, start: 0, end: 2_000 },
      { id: 'watch', kind: 'show', ok: true, start: 2_000, end: 7_000 },
    ],
  };
  const full = planCut(record, 'full');
  assert.ok(full.chapters.some(({ text }) => text === 'Watch'));
  writeFileSync(path.join(dist, 'segments.json'), JSON.stringify(record));
  writeFileSync(path.join(dist, 'manifest.json'), JSON.stringify({
    mode: record.mode, problems: [], cuts: { full },
  }));
  const checker = fileURLToPath(new URL('./check-demo.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [checker, '--dist', dist], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /full: missing recorded spans watch-live, grid/);
});

test('the render command preserves the recording when output contains input', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'paracosm-demo-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const recording = path.join(root, 'recording');
  mkdirSync(recording);
  const segments = path.join(recording, 'segments.json');
  const raw = path.join(recording, 'raw.webm');
  const record = JSON.stringify({
    scenario: mars.labels.name, whatIf: mars.labels.tagline, segments: [],
  });
  writeFileSync(segments, record);
  writeFileSync(raw, 'source footage');

  const command = fileURLToPath(new URL('./render-demo.mjs', import.meta.url));
  for (const output of [recording, root]) {
    const result = spawnSync(process.execPath, [command, '--in', recording, '--out', output], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /output directory must be separate from or inside the recording directory/);
    assert.equal(readFileSync(segments, 'utf8'), record);
    assert.equal(readFileSync(raw, 'utf8'), 'source footage');
  }
});
