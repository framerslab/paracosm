import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'react-dom/server';
import * as React from 'react';
import { ReplayBanner } from './ReplayBanner.js';
import { pairResultWords } from './VerdictBanner.js';

// The parts this file's banner is made of are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

// SSR-only render: the banner fetches `/sessions/:id` from useEffect on
// mount, which doesn't fire under react-dom/server. That's fine — the
// banner's fallback rendering ("saved run" with no subline) is exactly
// what we want to assert against, since it isolates the visual contract
// from any session-data variability.

test('ReplayBanner: no inline opacity hacks on the muted spans', () => {
  const html = renderToString(<ReplayBanner replaySessionId="abc" />);
  // Prior bug: muted spans used `style={{ opacity: 0.7 }}` and
  // `style={{ opacity: 0.55 }}` to dim text on top of the rust accent.
  // Those drop contrast below WCAG AA. Post-fix: muted text comes from
  // the token classes (--text-2 / --text-3), no inline opacity.
  assert.equal(
    html.includes('opacity:0.55') || html.includes('opacity:0.7') || html.includes('opacity: 0.55') || html.includes('opacity: 0.7'),
    false,
    `Inline opacity hack still present in rendered HTML: ${html}`,
  );
});

test('ReplayBanner: cached-playback tag is preceded by a separator (no run-on with the timestamp)', () => {
  const html = renderToString(<ReplayBanner replaySessionId="abc" />);
  // The bug surfaced as "8:28 AMcached playback (no new LLM cost)" with
  // no separator. Post-fix: a leading "· " character precedes the tag,
  // independent of the inline whitespace from React's text rendering.
  assert.match(html, /·\s*cached playback/);
});

test('ReplayBanner: REPLAYING strong + EXIT REPLAY button still render', () => {
  const html = renderToString(<ReplayBanner replaySessionId="abc" />);
  assert.match(html, /<strong[^>]*>REPLAYING<\/strong>/);
  assert.match(html, /EXIT REPLAY/);
});

test('ReplayBanner: the one-row line names the run, or its result once it can be told, and folds the whole sentence', () => {
  const row = (html: string) => /<button[^>]*aria-expanded[^>]*>([^<]*)/.exec(html)?.[1];
  const alone = renderToString(<ReplayBanner watch compact replaySessionId="abc" />);
  assert.equal(row(alone), 'Saved run');
  assert.match(alone, /hidden=""[^>]*><p role="status"/);
  const ended = renderToString(<ReplayBanner watch compact replaySessionId="abc"
    result={{ ...pairResultWords({ mode: 'pair', winner: 'B', winnerName: 'Dietrich Voss' })!, onSeeOnWatch: () => undefined }} />);
  assert.equal(row(ended), 'Saved run: Dietrich Voss wins');
  assert.match(ended, /The verdict is in: Dietrich Voss wins\./);
  assert.match(ended, /See it on Watch/);
});

test('ReplayBanner: until the run is named a quiet bar stands in the name\'s place, and no whole sentence is said without it', () => {
  const wide = renderToString(<ReplayBanner watch replaySessionId="abc" />);
  assert.match(wide, /<p role="status" aria-atomic="true">Watching a (<!-- -->)?saved run<span[^>]*data-words=/);
  // The rest of the sentence is the bar's own shape, no text of the page.
  assert.doesNotMatch(wide.replace(/data-words="[^"]*"/g, ''), /No model is called/);
  const phone = renderToString(<ReplayBanner watch compact replaySessionId="abc" />);
  assert.match(phone, /<button[^>]*aria-expanded[^>]*>Saved run<span[^>]*data-words=/);
});

test('ReplayBanner: a line minimized or closed leaves nothing on the page, on a phone or wider, with or without its result', () => {
  const result = { ...pairResultWords({ mode: 'pair', winner: 'B', winnerName: 'Dietrich Voss' })!, onSeeOnWatch: () => undefined };
  for (const shown of ['minimized', 'closed'] as const) {
    for (const compact of [false, true]) {
      assert.equal(renderToString(<ReplayBanner watch compact={compact} replaySessionId="abc" shown={shown} result={result} />), '',
        `${shown}, ${compact ? 'phone' : 'wider'}`);
    }
    assert.equal(renderToString(<ReplayBanner replaySessionId="abc" shown={shown} />), '', `${shown}, the old banner`);
  }
  assert.match(renderToString(<ReplayBanner watch replaySessionId="abc" shown="open" />), /Leave the replay/);
});

test('pairResultWords: a tie, a run with no verdict, and none yet', () => {
  assert.deepEqual(pairResultWords({ winner: 'tie' }), { short: 'a tie', sentence: 'The verdict is in: a tie.' });
  assert.deepEqual(pairResultWords({ skipped: true }), { short: 'no verdict', sentence: 'No verdict came back for this run.' });
  assert.deepEqual(pairResultWords({ skipped: true, reason: 'economics_skip' }),
    { short: 'no verdict', sentence: 'This run’s economics profile skips the verdict.' });
  assert.equal(pairResultWords({}), null);
});
