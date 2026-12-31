/** The dashboard's page as the server writes it: the header, the frame, the tab's files and the answers. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BOOT_ANSWERS_ID, TAB_FRAMES_FILE, dashboardPageHtml, readTabFrames, type TabFrames } from './dashboard-page.js';

const BUILT = '<html><head><title>x</title></head><body><div id="root"><!--dashboard:header--><div id="main-content"><!--dashboard:frame--></div></div><!--dashboard:answers--></body></html>';
const FRAMES: TabFrames = {
  frames: { studio: '<h2>Make a scenario</h2><p>$& and $1</p>', 'sim:empty': '<h2>No run yet.</h2>', sim: '<i>a run</i>', 'sim:other': '<i>a twin</i>' },
  files: { studio: { scripts: ['assets/StudioTab-1.js', 'assets/shared-2.js'], styles: ['assets/StudioTab-1.css'] } },
};
const page = (path: string, known: Parameters<typeof dashboardPageHtml>[3] = { run: false, answers: {} }, frames = FRAMES) => (
  dashboardPageHtml(BUILT, frames, new URL(path, 'http://localhost'), known));
const answersOf = (html: string): unknown => JSON.parse(new RegExp(`<script type="application/json" id="${BOOT_ANSWERS_ID}">(.*?)</script>`, 's').exec(html)![1]);

test('the page opens with the site header on the asked tab, that tab\'s frame and its files', () => {
  const html = page('/sim?tab=studio');
  assert.match(html, /<header class="sh-bar"[^>]*data-page="sim" data-current="studio"/);
  assert.match(html, /<a class="sh-key" data-tab="studio"[^>]*aria-current="page"/);
  assert.equal(html.match(/aria-current="page"/g)?.length, 1, 'one key is marked');
  // The frame's words are not live yet: nothing in it takes the focus or is read out.
  assert.match(html, /<section class="boot-frame" data-boot-frame inert aria-hidden="true"><h2>Make a scenario<\/h2><p>\$& and \$1<\/p><\/section>/);
  assert.match(html, /<link rel="modulepreload" crossorigin href="\/assets\/StudioTab-1\.js"><link rel="modulepreload" crossorigin href="\/assets\/shared-2\.js"><link rel="preload" as="style" crossorigin href="\/assets\/StudioTab-1\.css"><\/head>/);
  assert.doesNotMatch(html, /<!--dashboard:/, 'no place is left unfilled');
  assert.match(html, new RegExp(`<link rel="expect" href="#${BOOT_ANSWERS_ID}" blocking="render">.*</head>`), 'the first drawing waits for the header and the frame');
});

test('a tab in the page\'s own script asks for no file, and one without a frame gets its header alone', () => {
  const html = page('/sim?tab=chat');
  assert.doesNotMatch(html, /modulepreload|data-boot-frame/);
  assert.match(html, /data-current="chat"/);
  assert.match(page('/sim?tab=sim'), /<h2>No run yet\.<\/h2>/);
  assert.doesNotMatch(page('/sim?tab=sim', { run: true, answers: {} }), /No run yet/, 'a visitor with a run is never told there is none');
  assert.doesNotMatch(page('/sim?tab=sim', { answers: {} }), /No run yet/, 'nor is one whose address names a run');
});

test('a saved run stays on the page\'s keys, and the page of no run brings the wait for one that only the tab knows of', () => {
  const saved = page('/sim?tab=reports&replay=a%2Fb%26c');
  assert.match(saved, /data-tab="sim"[^>]*href="\/sim\?tab=sim&amp;replay=a%2Fb%26c"/);
  assert.match(saved, /data-tab="quickstart"[^>]*href="\/sim\?tab=quickstart&amp;replay=a%2Fb%26c"/);
  assert.match(page('/sim?tab=studio'), /data-tab="sim"[^>]*href="\/sim\?tab=sim"/);
  assert.ok(page('/sim?tab=sim').includes('<h2>No run yet.</h2><div data-near="run"><i>a run</i></div><div data-near="twin"><i>a twin</i></div></section>'));
  for (const known of [page('/sim?tab=studio'), page('/sim?tab=sim', { run: true, answers: {} })]) assert.ok(!known.includes('data-near'));
});

test('the answers stand in the page as data that can close no element', () => {
  const answers = { '/scenario': { id: 'x', labels: { name: '</script><b>\u2028' } }, '/rate-limit': { remaining: 1 } };
  const html = page('/sim', { run: true, answers });
  assert.deepEqual(answersOf(html), { ...answers, run: true });
  assert.equal(html.match(/<\/script>/g)?.length, 1);
  assert.deepEqual(answersOf(page('/sim', { answers: {} })), {}, 'a run that is not known is not mentioned');
});

test('the frames file is read as the build wrote it, and a build without one has none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-frames-'));
  try {
    assert.deepEqual(readTabFrames(dir), { frames: {}, files: {} });
    writeFileSync(join(dir, TAB_FRAMES_FILE), JSON.stringify({ ...FRAMES, files: { ...FRAMES.files, viz: { scripts: ['assets/Viz.js', '"><script>'], styles: 'no' } } }));
    assert.deepEqual(readTabFrames(dir), { frames: FRAMES.frames, files: { ...FRAMES.files, viz: { scripts: ['assets/Viz.js'], styles: [] } } });
    writeFileSync(join(dir, TAB_FRAMES_FILE), '{');
    assert.deepEqual(readTabFrames(dir), { frames: {}, files: {} });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
