/**
 * The digital twin API page's clip (feature 3 of
 * docs/design/digital-twin-page-2026-12-08/FEATURES.md): the worked example
 * run in the live Digital twin tab, recorded by
 * scripts/remotion/record-twin-clip.mjs, under the page's keys.
 *
 * These tests hold what the server writes: the clip's player with only its
 * metadata fetched before a press, its poster with nothing drawn over it, the
 * VP9 and H.264 copies and the captions track, the caption, the error line,
 * Play the clip (shown by the page's script) and What the clip shows, whose
 * lines are the track's own. A build with the poster alone shows it as a
 * picture with its caption, and a build with neither shows no clip. Where
 * the build holds the poster, it is the page's picture for search and
 * shared links. The clip the repository holds is the worked example's.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { captionLines, readTwinClip, TWIN_CLIP_FILES } from '../../src/server/digital-twin-clip.js';
import { sitePageHtml, TWIN_CLIP_WORDS, type SitePageContext } from '../../src/server/site-pages.js';

const root = resolve(import.meta.dirname, '..', '..');
const demoDir = join(root, 'assets', 'demo');
const ORIGIN = 'https://paracosm.agentos.sh';

const VTT = 'WEBVTT\n\n1\n00:00:00.000 --> 00:00:04.200\nThe worked example, filled in: Dana Okafor and a three-step setup\n\n2\n00:00:04.200 --> 00:00:14.000\nRun digital twin: 2 turns on the\ndemo\'s keys, shown at 6× speed\n\nNOTE a note is no cue\n\n3\n00:00:14.000 --> 00:00:24.000\n<b>The result</b>: the turns, the decisions and the measures of Dana\'s first week\n';

const context = (twinClip: SitePageContext['twinClip']): SitePageContext => ({
  version: '0.0.0-test', landingHtml: null, keyIdleMinutes: 30, hostedDemo: false, twinTurns: 2, twinRecording: null, twinClip,
});

const head = (html: string) => html.slice(0, html.indexOf('</head>'));
const clipOf = (html: string) => html.match(/<figure class="sp-clip">[\s\S]*?<\/figure>/)?.[0] ?? '';

test('a captions track gives its cue lines in order, with no header, timing, note or markup', () => {
  assert.deepEqual(captionLines(VTT), [
    'The worked example, filled in: Dana Okafor and a three-step setup',
    "Run digital twin: 2 turns on the demo's keys, shown at 6× speed",
    "The result: the turns, the decisions and the measures of Dana's first week",
  ]);
  assert.deepEqual(captionLines('WEBVTT\n'), []);
});

test('a cue\'s tags come out whole, a tag hidden inside another included, and no angle bracket is left', () => {
  const vtt = 'WEBVTT\n\n00:00.000 --> 00:02.000\n<v Narrator><i>The</i> run</v> <<b>script>starts\n\n00:02.000 --> 00:04.000\nthree < four\n';
  const lines = captionLines(vtt);
  assert.deepEqual(lines, ['The run starts', 'three four']);
  for (const line of lines) assert.doesNotMatch(line, /[<>]/);
});

test('a build reads its clip: all three files, the poster alone, or none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-twin-clip-'));
  try {
    assert.equal(readTwinClip(dir), null, 'no poster, no clip');
    writeFileSync(join(dir, TWIN_CLIP_FILES.poster), 'jpg');
    assert.deepEqual(readTwinClip(dir), { poster: '/demo/digital-twin-first-week-poster.jpg', video: null, lines: [] }, 'the poster alone is the empty state');
    writeFileSync(join(dir, TWIN_CLIP_FILES.captions), VTT);
    const clip = readTwinClip(dir);
    assert.deepEqual(clip?.video, {
      src: '/demo/digital-twin-first-week.mp4',
      webm: '/demo/digital-twin-first-week.webm',
      captions: '/demo/digital-twin-first-week.vtt',
    });
    assert.equal(clip?.lines.length, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the hosted demo lists only the encodes it holds, and a build with neither shows the poster alone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-twin-clip-'));
  try {
    writeFileSync(join(dir, TWIN_CLIP_FILES.poster), 'jpg');
    writeFileSync(join(dir, TWIN_CLIP_FILES.captions), VTT);
    // An npm installation holds the poster and the track and sends both encodes to the hosted copy.
    assert.deepEqual(readTwinClip(dir)?.video, {
      src: '/demo/digital-twin-first-week.mp4',
      webm: '/demo/digital-twin-first-week.webm',
      captions: '/demo/digital-twin-first-week.vtt',
    });
    // The hosted demo with neither encode draws the still, never a player with dead sources.
    assert.deepEqual(readTwinClip(dir, { hosted: true }), { poster: '/demo/digital-twin-first-week-poster.jpg', video: null, lines: [] });
    // With the MP4 alone it lists the MP4 alone.
    writeFileSync(join(dir, TWIN_CLIP_FILES.video), 'mp4');
    const one = readTwinClip(dir, { hosted: true });
    assert.deepEqual(one?.video, { src: '/demo/digital-twin-first-week.mp4', webm: null, captions: '/demo/digital-twin-first-week.vtt' });
    const figure = clipOf(sitePageHtml('digital-twin', context(one)));
    assert.match(figure, /<source src="\/demo\/digital-twin-first-week\.mp4" type="video\/mp4">/);
    assert.doesNotMatch(figure, /video\/webm/, 'no source for the encode the server does not hold');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a track that cannot be read leaves the poster and the page still renders', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-twin-clip-'));
  try {
    writeFileSync(join(dir, TWIN_CLIP_FILES.poster), 'jpg');
    // A folder at the track's path: existsSync says yes, the read fails.
    mkdirSync(join(dir, TWIN_CLIP_FILES.captions));
    const clip = readTwinClip(dir);
    assert.deepEqual(clip, { poster: '/demo/digital-twin-first-week-poster.jpg', video: null, lines: [] });
    assert.match(clipOf(sitePageHtml('digital-twin', context(clip))), /<img class="sp-clip-poster"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the page writes the clip under its keys: metadata only, no control over the poster, the caption, the row and the fold', () => {
  const clip = { poster: '/demo/digital-twin-first-week-poster.jpg', video: { src: '/demo/digital-twin-first-week.mp4', webm: '/demo/digital-twin-first-week.webm', captions: '/demo/digital-twin-first-week.vtt' }, lines: captionLines(VTT) };
  const html = sitePageHtml('digital-twin', context(clip));
  const figure = clipOf(html);
  assert.ok(figure, 'the page holds the clip');
  // Under the key row, inside the first section, before "The call".
  assert.ok(html.indexOf('<div class="sp-ways">') < html.indexOf('<figure class="sp-clip">'));
  assert.ok(html.indexOf('<figure class="sp-clip">') < html.indexOf('<section class="lp-sec sp-call"'));
  const video = figure.match(/<video\b[^>]*>/)?.[0] ?? '';
  assert.match(video, /\spreload="none"/, 'nothing of the clip is fetched before a press');
  assert.match(video, /\smuted\b/);
  assert.match(video, /\splaysinline\b/);
  assert.doesNotMatch(video, /\scontrols\b|\sautoplay\b/, 'no control drawn over the poster, nothing plays by itself');
  assert.match(video, /\sposter="\/demo\/digital-twin-first-week-poster\.jpg"/);
  assert.match(video, new RegExp(`\\saria-label="${TWIN_CLIP_WORDS.name.split("'").join('&#39;')}"`));
  const sources = [...figure.matchAll(/<source src="([^"]+)" type="([^"]+)">/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(sources, [['/demo/digital-twin-first-week.webm', 'video/webm'], ['/demo/digital-twin-first-week.mp4', 'video/mp4']]);
  assert.match(figure, /<track kind="captions" src="\/demo\/digital-twin-first-week\.vtt" srclang="en" label="English">/);
  assert.ok(figure.includes(`<figcaption class="sp-clip-caption" data-text="other">A twin run in the demo&#39;s Digital twin tab: the subject and the change go in, the turns arrive, the result opens.</figcaption>`));
  assert.match(figure, /<p class="sp-clip-error" data-text="other" role="status" hidden>The clip did not load\. The picture shows the same run&#39;s result\.<\/p>/);
  // Play the clip and What the clip shows on one row; the script shows the key.
  const row = figure.match(/<div class="sp-clip-row">[\s\S]*?<\/details>\s*<\/div>/)?.[0] ?? '';
  assert.match(row, /^<div class="sp-clip-row">\s*<button type="button" class="lp-star sp-clip-play" aria-pressed="false" hidden>Play the clip<\/button>\s*<details class="sp-clip-lines"><summary data-text="other">What the clip shows<\/summary>/);
  const lines = [...row.matchAll(/<li>([^<]+)<\/li>/g)].map((m) => m[1].replaceAll('&#39;', "'"));
  assert.deepEqual(lines, captionLines(VTT), "the fold's lines are the clip's captions, in order");
  // The poster is the page's picture for search and shared links.
  const poster = `${ORIGIN}/demo/digital-twin-first-week-poster.jpg`;
  assert.ok(head(html).includes(`<meta property="og:image" content="${poster}">`));
  assert.ok(head(html).includes(`<meta name="twitter:image" content="${poster}">`));
  const ld = JSON.parse(head(html).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] ?? '{}') as { image?: string };
  assert.equal(ld.image, poster);
});

test('a build with the poster alone shows it as a picture with its caption, and a build with neither shows no clip', () => {
  const posterOnly = clipOf(sitePageHtml('digital-twin', context({ poster: '/demo/digital-twin-first-week-poster.jpg', video: null, lines: [] })));
  assert.match(posterOnly, /<img class="sp-clip-poster" src="\/demo\/digital-twin-first-week-poster\.jpg" width="1280" height="720" alt="A twin run in the demo&#39;s Digital twin tab: the subject and the change go in, the turns arrive, the result opens\.">/);
  assert.match(posterOnly, /<figcaption class="sp-clip-caption"/);
  assert.doesNotMatch(posterOnly, /<video|sp-clip-play|<details/, 'no player, no key and no fold');
  const none = sitePageHtml('digital-twin', context(null));
  assert.equal(clipOf(none), '');
  assert.ok(head(none).includes(`<meta property="og:image" content="${ORIGIN}/brand/social/paracosm-social-1200x630.png">`), 'the site\'s share card stands in');
});

test('the clip the repository holds is the worked example in the Digital twin tab, with its three files and three lines', () => {
  const clip = readTwinClip(demoDir);
  assert.ok(clip?.video, 'assets/demo holds the clip, its poster and its track');
  for (const file of Object.values(TWIN_CLIP_FILES)) assert.ok(readFileSync(join(demoDir, file)).length > 0, `${file} is not empty`);
  assert.equal(clip.lines.length, 3);
  assert.match(clip.lines[0], /Dana Okafor and a three-step setup/);
  assert.match(clip.lines[2], /result/);
  // The package ships the poster and the track, and a server installed from it sends the clip's addresses to the hosted copy.
  const files = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8')) as { files: string[] }).files;
  assert.ok(files.includes(`assets/demo/${TWIN_CLIP_FILES.poster}`));
  assert.ok(files.includes(`assets/demo/${TWIN_CLIP_FILES.captions}`));
  assert.ok(!files.includes(`assets/demo/${TWIN_CLIP_FILES.video}`) && !files.includes(`assets/demo/${TWIN_CLIP_FILES.webm}`));
});

test("the README's twin clip links are the worked example's clip", () => {
  const readme = readFileSync(join(root, 'README.md'), 'utf-8');
  assert.doesNotMatch(readme, /digital-twin-maria/, 'no patient clip is linked');
  assert.equal(readme.match(/https:\/\/paracosm\.agentos\.sh\/demo\/digital-twin-first-week\.mp4/g)?.length, 2);
});
