/**
 * The Run tab's placeholder as the build writes it into the page, and the
 * brief of a page that knows its scenario from the start: its words are
 * there in the first draw, before any effect has run.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BriefCompiler, type LoadedScenario } from '../BriefCompiler.js';
import { QUICKSTART_TEMPLATES } from '../quickstart-templates.js';
import { RunPlaceholder } from './RunPlaceholder.js';
import { loadedAtOnce } from './ScenarioPicker.js';
import { ServerFactsProvider } from './useServerFacts.js';

(globalThis as { React?: unknown }).React = React;

const wordsOf = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('the first screen stands with its tabs, steps, headings, sources and examples', () => {
  const words = wordsOf(renderToStaticMarkup(<RunPlaceholder />));
  for (const said of [
    'Simulation', 'Digital twin', 'Pick a scenario above, or write your own and press Compile.', 'Choose who leads.',
    'Press Start, watch the run on Watch, and read the Report.', 'Make or choose a scenario', 'Ready', 'Write', 'Link', 'PDF', 'Examples', 'Brief',
    ...QUICKSTART_TEMPLATES.map(example => example.name),
  ]) assert.ok(words.includes(said), said);
});

test('it names no scenario, no free run and no empty brief', () => {
  const html = renderToStaticMarkup(<RunPlaceholder />);
  const words = wordsOf(html);
  for (const early of ['Mars Genesis', 'free runs left', 'Checking', '0 / 50,000', 'is loaded', 'The demo runs']) assert.ok(!words.includes(early), early);
  assert.ok(!html.includes('Describe the place'), 'the field asks for no words while the scenario’s own are on their way');
  assert.doesNotMatch(html, /tabindex="0"|\bhref=/i, 'nothing in it takes the focus');
});

test('the Digital twin tab’s address opens on that tab’s heading and its form, with every field named and none filled', () => {
  const html = renderToStaticMarkup(<RunPlaceholder section="twin" />);
  assert.match(html, /<h1[^>]*>Digital twin<\/h1>/);
  assert.ok(!html.includes('Make or choose a scenario'));
  const words = wordsOf(html);
  for (const said of ['Subject', 'Profile (JSON)', 'Signals (JSON)', 'Intervention', 'Adherence', 'World', 'Decider', 'Turns', 'Set turns']) assert.ok(words.includes(said), said);
  for (const early of ['This twin runs in', 'The demo runs', 'seed 11', 'free runs left', 'Name the subject']) assert.ok(!words.includes(early), early);
  assert.doesNotMatch(html, /tabindex="0"|\bhref=|<textarea[^>]*>[^<]/i, 'nothing in it takes the focus or holds a value');
});

const nothing = () => undefined;
const briefOf = (loaded: LoadedScenario | null, loadedWaits = false): string => renderToStaticMarkup(
  <ServerFactsProvider>
    <BriefCompiler brief="" own={false} loaded={loaded} loadedWaits={loadedWaits} payer="host" size={2} locked={false} onBrief={nothing} onLink={nothing}
      onBusy={nothing} goToDraft={{ current: nothing }} steps={{ current: { compile: nothing, load: nothing } }} onNext={nothing} />
  </ServerFactsProvider>,
);
const TAGLINE = 'First permanent Mars colony, 100 colonists in hostile terrain.';

test('a scenario whose file states its premise fills the brief in the first draw', () => {
  const loaded = loadedAtOnce({ labels: { name: 'Mars Genesis', tagline: TAGLINE }, sourceUrl: 'https://example.com/mars.json' });
  assert.deepEqual(loaded, { name: 'Mars Genesis', text: TAGLINE, canChoose: false });
  const html = briefOf(loaded);
  assert.match(html, new RegExp(`<textarea[^>]*>${TAGLINE}</textarea>`));
  assert.ok(wordsOf(html).includes('Mars Genesis is loaded.'));
  assert.ok(wordsOf(html).includes(`${TAGLINE.length} / 50,000`));
});

test('a compiled scenario’s brief waits for its own words, which come with the list of scenarios', () => {
  assert.equal(loadedAtOnce({ labels: { name: 'My clinic', tagline: 'What its file states.' } }), null);
  const html = briefOf(null, true);
  assert.ok(!wordsOf(html).includes('is loaded'));
  assert.ok(!html.includes('Describe the place'));
  assert.ok(!wordsOf(html).includes('0 / 50,000'));
});

test('where the scenario did not load the brief is an empty field that asks for the visitor’s words', () => {
  const html = briefOf(null, false);
  assert.ok(html.includes('Describe the place'));
  assert.ok(wordsOf(html).includes('0 / 50,000'));
});
