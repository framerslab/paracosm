import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FPS, chaptersVtt, planCut, recordingOffset } from './demo-plan.mjs';

const mars = JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8'));

test('the entry point can start without a duplicate module binding', () => {
  const recorder = fileURLToPath(new URL('./record-demo.mjs', import.meta.url));
  const result = spawnSync(process.execPath, ['--check', recorder], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

function calmMarsRecording() {
  let at = 1000;
  const spans = [
    ['write', 2400], ['compile', 96000, 'wait'], ['read', 1900],
    ['leaders', 5300], ['start', 2100],
    ['watch-live', 176000, 'wait'], ['watch', 3800], ['grid', 1300],
    ['reports', 6800], ['replay', 2400], ['fork', 4500],
  ];
  const segments = spans.map(([id, duration, kind = 'show']) => {
    const start = at;
    at += duration;
    return { id, kind, ok: true, start, end: at };
  });
  return { mode: 'live', scenario: mars.labels.name, whatIf: mars.labels.tagline, segments };
}

test('the Mars recording has a readable full cut and a two-component loop', () => {
  const record = calmMarsRecording();
  const full = planCut(record, 'full');
  const hero = planCut(record, 'hero');
  assert.ok(full.totalFrames >= 58 * FPS && full.totalFrames <= 60 * FPS);
  assert.ok(hero.totalFrames <= 25 * FPS);
  assert.equal(full.titleFrames, 2 * FPS);
  assert.equal(full.endFrames, 3 * FPS);
  assert.deepEqual(full.chapters.map(({ text }) => text), [
    'Write your own what-if', 'Run with its leaders', 'Watch the run play',
    'Reports and the verdict', 'Fork and replay',
  ]);
  assert.deepEqual(hero.chapters.map(({ text }) => text), ['Watch the run play', 'Reports and the verdict']);
  for (const plan of [full, hero]) {
    assert.equal(plan.chapters[0].start, plan.titleFrames);
    assert.equal(plan.chapters.at(-1).end, plan.totalFrames - plan.endFrames);
    for (const [index, chapter] of plan.chapters.entries()) {
      const { start, end } = chapter;
      const component = plan.components[index];
      assert.deepEqual(plan.cues[index], { start, end, text: component.caption });
      assert.ok(end - start >= 10 * FPS && end - start <= 12 * FPS);
      assert.equal(component.openFrames, Math.round(1.5 * FPS));
      assert.ok(component.holdFrames >= 2 * FPS && component.holdFrames <= 3 * FPS);
      assert.ok(component.focus.zoom > 1 && component.focus.zoom <= 1.4);
      if (index) assert.equal(plan.components[index - 1].from + plan.components[index - 1].frames - component.from, 12);
      for (const [i, piece] of component.pieces.entries()) {
        const source = record.segments.find(({ id }) => id === piece.id);
        assert.equal(piece.speed > 1, source.kind === 'wait');
        assert.equal(piece.srcStart, source.start / 1000);
        assert.equal(piece.srcEnd, source.end / 1000);
        if (i) assert.equal(component.pieces[i - 1].srcEnd, piece.srcStart);
      }
    }
  }
  assert.match(chaptersVtt(full), /Watch the run play\n/);
});

test('the Mars edit uses the video clock when recording starts after page creation', () => {
  const record = { ...calmMarsRecording(), syncMs: 1300 };
  const pixels = Buffer.alloc(3 * 90);
  for (let frame = 15; frame < 28; frame++) pixels.set([250, 0, 250], frame * 3);
  const offset = recordingOffset(pixels, record.syncMs);
  assert.equal(offset, -0.8);
  const opening = planCut(record, 'full').components[0].pieces[0];
  assert.ok(Math.abs(opening.srcStart + offset - 0.2) < 0.0001);
  assert.throws(() => recordingOffset(Buffer.alloc(90), record.syncMs), /sync marker/);
});

test('the media checker requires a caption across the entire Mars component', (t) => {
  const dist = mkdtempSync(path.join(tmpdir(), 'paracosm-demo-check-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  const record = calmMarsRecording();
  const full = planCut(record, 'full');
  const cues = full.cues.map(({ start, end, text }) => ({ start: start / FPS, end: end / FPS, text }));
  cues[0].end -= 1;
  writeFileSync(path.join(dist, 'segments.json'), JSON.stringify({ ...record, forkLeaderSelected: true }));
  writeFileSync(path.join(dist, 'manifest.json'), JSON.stringify({
    mode: record.mode, problems: [], cuts: { full: {
      components: full.components,
      pieces: full.components.flatMap(({ pieces }) => pieces),
      cues, chapterCues: full.chapters.map(({ start, end, text }) => ({ start: start / FPS, end: end / FPS, text })),
      titleSeconds: full.titleFrames / FPS, endSeconds: full.endFrames / FPS,
    } },
  }));
  const checker = fileURLToPath(new URL('./check-demo.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [checker, '--dist', dist], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /full: caption must cover the whole component Write your own what-if/);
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
