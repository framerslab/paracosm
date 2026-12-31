/**
 * Chat with nobody to list yet: what the panel shows as it opens, while a
 * run's people are read, and what it says once that has taken too long.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ScenarioContext } from '../../App.js';
import { computeGameState } from '../../hooks/useGameState.js';
import { LOAD_STALL_MS } from '../shared/Loading.js';
import { ChatPanel } from './ChatPanel.js';

(globalThis as { React?: unknown }).React = React;

const SCENARIO = { id: 'mars-genesis', labels: { name: 'Mars Genesis', settlementNoun: 'colony' } } as unknown as React.ContextType<typeof ScenarioContext>;
const nothing = () => undefined;
const wordsOf = (html: string): string => html.replace(/<[^>]*>/g, ' ').replaceAll('&#x27;', "'").replace(/\s+/g, ' ');

/** The page's clock, as each test reads it. */
let clock = 0;

/** The panel as it opens at `address`, and once its wait, counted from that first drawing, has taken too long. */
function drawn(address: string, { savedRun = null, phone = false }: { savedRun?: string | null; phone?: boolean } = {}) {
  const page = globalThis as { window?: unknown };
  page.window = {
    location: { href: `http://localhost${address}` },
    matchMedia: (query: string) => ({ matches: phone && query === '(max-width: 599.98px)' }),
  };
  const draw = () => renderToStaticMarkup(
    <ScenarioContext.Provider value={SCENARIO}>
      <ChatPanel state={computeGameState([], false)} active beside={false} opened={0} ask={null} onClose={nothing} onOpenPage={nothing}
        savedRun={savedRun} liveRunKey={null} onRetrySavedRun={nothing} feedRead={savedRun === null}
        onStartRun={nothing} onOpenWatchTurn={nothing} onAddKey={nothing} />
    </ScenarioContext.Provider>,
  );
  try {
    clock = 0;
    const opening = draw();
    clock = LOAD_STALL_MS;
    return { opening, late: draw() };
  } finally {
    delete page.window;
  }
}

test('people who take too long to come are said to, with Try again in place of the blocks that stood for them', t => {
  t.mock.method(performance, 'now', () => clock);
  const EXAMPLE = 'The example run is taking longer than usual.';
  for (const [address, savedRun, said] of [
    ['/sim?tab=chat', null, EXAMPLE],
    ['/sim?tab=chat&replay=saved-1', 'saved-1', "This run's people are taking longer than usual."],
    // The example run, asked for by its address, is what the panel waits for, though a saved run is on its way too.
    ['/sim?tab=chat&replay=saved-1&run=example', 'saved-1', EXAMPLE],
  ] as const) {
    const { opening, late } = drawn(address, { savedRun });
    assert.ok(opening.includes('data-placeholder-box="chat-people"'), address);
    assert.ok(!wordsOf(opening).includes('Try again'), address);
    assert.ok(wordsOf(late).includes(`${said} Try again`), `${address}: ${wordsOf(late)}`);
    assert.ok(!late.includes('data-placeholder'), address);
  }
});

test('on a phone, the wait is said once, outside the two columns, whichever of them the address opens on', t => {
  t.mock.method(performance, 'now', () => clock);
  const SAID = 'Reading this run';
  for (const [address, view] of [['/sim?tab=chat', 'people'], ['/sim?tab=chat&run=example&colony=1&agent=col-erik-lindqvist', 'conversation']] as const) {
    const { opening, late } = drawn(address, { phone: true });
    assert.ok(opening.includes(`data-view="${view}"`), address);
    assert.equal(opening.split(SAID).length - 1, 1, address);
    assert.ok(opening.indexOf(SAID) < opening.indexOf('<section'), address);
    // What took too long is said in the people's column, so a phone shows that one.
    assert.ok(late.includes('data-view="people"') && !late.includes(SAID), address);
  }
});
