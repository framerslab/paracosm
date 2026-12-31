/**
 * The server and the dashboard read an address's tab by the same rules, so
 * the page the server sends (src/server/dashboard-page.ts) opens on the tab
 * its script then draws.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPENING_TABS, TWIN_EXAMPLES, nearFrames, openingFrame, openingFrames, openingTab } from '../../src/server/dashboard-page.js';
import { DASHBOARD_TABS, getDashboardTabFromHref, movedRunSettingsHref, readChatPlace, savedRunPlayHref } from '../../src/dashboard/src/tab-routing.js';
import { onePressWatchHref } from '../../src/dashboard/src/components/quickstart/first-screen/onePress.js';
import { TWIN_EXAMPLE_LINES, twinExampleIn } from '../../src/dashboard/src/components/digital-twin/twinCardWords.js';
import { studioOpens } from '../../src/dashboard/src/components/studio/studioOpens.js';

const ORIGIN = 'https://paracosm.example';
const at = (path: string) => new URL(path, ORIGIN);

/** The tab the dashboard opens on, once main.tsx has rewritten the address. */
function dashboardTab(path: string): string {
  let href = at(path).href;
  href = onePressWatchHref(href) ?? href;
  href = savedRunPlayHref(href) ?? href;
  href = movedRunSettingsHref(href) ?? href;
  return getDashboardTabFromHref(href);
}

const ADDRESSES = [
  '/sim', '/sim?tab=quickstart', '/sim?tab=sim', '/sim?tab=viz', '/sim?tab=settings', '/sim?tab=reports', '/sim?tab=chat', '/sim?tab=library', '/sim?tab=studio',
  '/sim?tab=branches', '/sim?tab=log', '/sim?tab=studio&sub=branches', '/sim?tab=settings&sub=log', '/sim?tab=nothing', '/sim?tab=',
  '/sim?tab=settings&focus=run-settings', '/sim?tab=settings&focus=api-key', '/sim?tab=settings&focus=api-key-anthropic', '/sim?focus=leaders',
  '/sim?start=1', '/sim?tab=quickstart&start=1', '/sim?start=1&make=twin', '/sim?start=1&replay=abc', '/sim?replay=abc', '/sim?replay=abc&tab=sim', '/sim?replay=abc&tab=reports',
  '/sim?make=twin', '/sim?tab=studio&scenario=mars-genesis', '/sim?tab=studio&edit=mars-genesis&from=run', '/sim?tab=chat&run=example&colony=1',
];

test('an address opens on the same tab for the server and for the dashboard', () => {
  for (const path of ADDRESSES) assert.equal(openingTab(at(path)), dashboardTab(path), path);
  assert.deepEqual([...OPENING_TABS].sort(), DASHBOARD_TABS.filter(tab => tab !== 'about').sort(), 'every tab the page can open on');
});

test('the frame follows what the address asks for and whether there is a run', () => {
  const frame = (path: string, run = false, known = {}) => openingFrame(at(path), { run, ...known });
  assert.equal(frame('/sim'), 'quickstart');
  assert.equal(frame('/sim?make=twin'), 'quickstart:twin');
  assert.deepEqual(TWIN_EXAMPLES, Object.keys(TWIN_EXAMPLE_LINES), 'the server knows the examples the card has');
  for (const named of [...TWIN_EXAMPLES, 'mars-genesis', 'constructor', '']) {
    const example = twinExampleIn(`?make=twin&twin=${named}`);
    assert.equal(frame(`/sim?tab=quickstart&make=twin&twin=${named}`), example ? `quickstart:twin:${example}` : 'quickstart:twin', named);
  }
  assert.equal(frame('/sim?twin=product-first-week'), 'quickstart');
  assert.equal(frame('/sim?tab=sim'), 'sim:empty');
  assert.equal(frame('/sim?tab=sim', true), 'sim');
  assert.equal(frame('/sim?tab=sim&replay=abc'), 'sim');
  assert.equal(frame('/sim?tab=sim&replay=abc&watchTurn=end'), 'sim:result');
  assert.equal(frame('/sim?tab=sim&replay=abc&watchTurn=3&watchPlace=2'), 'sim:second');
  assert.equal(frame('/sim?start=1'), 'sim:starting');
  assert.equal(frame('/sim?start=1&pick=mars-genesis&prompt=%20'), 'sim:starting');
  assert.equal(frame('/sim?start=1&prompt=What%20if%20the%20port%20closed%3F'), 'sim:building');
  assert.equal(frame('/sim?tab=reports'), 'reports:empty');
  // A run that has ended opens on its result again, saved or not, and a page of no run offers an earlier one.
  assert.equal(frame('/sim?tab=sim&watchTurn=end', true), 'sim:result');
  assert.equal(frame('/sim?tab=sim&watchTurn=end'), 'sim:empty');
  assert.equal(frame('/sim?tab=sim', false, { last: true }), 'sim:empty:last');
  assert.equal(frame('/sim?tab=reports', false, { last: true }), 'reports:empty:last');
  assert.equal(frame('/sim?tab=viz', false, { last: true }), 'viz:empty');
  assert.equal(frame('/sim?tab=sim&replay=abc&watchTurn=end', false, { other: true }), 'sim:other');
  assert.equal(frame('/sim?tab=reports&replay=abc'), 'reports');
  assert.equal(frame('/sim?tab=viz'), 'viz:empty');
  assert.equal(frame('/sim?tab=viz', true), 'viz');
  assert.equal(frame('/sim?tab=studio'), 'studio');
  assert.equal(frame('/sim?tab=branches'), 'studio:branches');
  assert.equal(frame('/sim?tab=studio&scenario=mars-genesis'), 'studio:scenario');
  // The server and the tab open the same screen of Studio for an address.
  const FRAMES = { start: 'studio', scenario: 'studio:scenario', branches: 'studio:branches' } as const;
  for (const search of ['', '&sub=branches', '&edit=mars-genesis', '&sub=branches&edit=mars-genesis', '&edit=%20&sub=branches', '&scenario=mars-genesis&sub=branches']) {
    assert.equal(frame(`/sim?tab=studio${search}`), FRAMES[studioOpens(at(`/sim?tab=studio${search}`).href)], search);
  }
  assert.equal(frame('/sim?tab=log'), 'settings:log');
  assert.equal(frame('/sim?tab=library'), 'library');
  assert.equal(frame('/sim?tab=library&view=table'), 'library:table');
  assert.equal(frame('/sim?tab=library&view=table&runId=abc'), 'library:run');
});

test('Chat\'s frame is the conversation where the panel reads a person in the address, and the people where it reads none', () => {
  for (const [path, person] of [
    ['/sim?tab=chat', false], ['/sim?tab=chat&run=example&colony=1', false], ['/sim?tab=chat&run=example&agent=', false],
    ['/sim?tab=chat&run=example&colony=2&agent=col-erik-lindqvist', true], ['/sim?tab=chat&replay=abc&agent=col-erik-lindqvist', true],
  ] as const) {
    assert.equal(readChatPlace(at(path).href).agent !== null, person, path);
    assert.equal(openingFrame(at(path), { run: false }), person ? 'chat:person' : 'chat', path);
  }
});

test('a saved run has its line over the tab\'s frame and its status line under it, on every tab', () => {
  const frames = (path: string, run = false) => openingFrames(at(path), { run });
  // The wait of a launch comes with Watch, for the browser that knows of one.
  assert.deepEqual(frames('/sim?tab=sim'), ['sim:empty', 'launch']);
  assert.deepEqual(frames('/sim?tab=sim', true), ['sim', 'launch']);
  assert.deepEqual(frames('/sim?start=1'), ['sim:starting']);
  assert.deepEqual(frames('/sim?tab=reports'), ['reports:empty']);
  assert.deepEqual(frames('/sim?tab=sim&replay=abc'), ['saved-line', 'sim', 'run-status']);
  assert.deepEqual(frames('/sim?tab=reports&replay=abc'), ['saved-line', 'reports', 'run-status']);
  assert.deepEqual(frames('/sim?tab=viz&replay=abc'), ['saved-line', 'viz', 'run-status']);
  assert.deepEqual(frames('/sim?tab=library&replay=abc'), ['saved-line', 'library', 'run-status']);
  assert.deepEqual(frames('/sim?tab=sim&replay=abc&watchTurn=1&instead=no_free_run'), ['saved-line:instead', 'sim', 'run-status']);
});

test('a tab that knows of a run the server does not find has that run\'s wait at hand, or its digital twin\'s page as a saved run\'s', () => {
  assert.deepEqual(nearFrames(at('/sim?tab=sim')), { run: ['sim'], twin: ['saved-line', 'sim:other', 'run-status'] });
  assert.deepEqual(nearFrames(at('/sim?tab=sim&watchTurn=end')).run, ['sim:result']);
  assert.deepEqual(nearFrames(at('/sim?tab=reports')), { run: ['reports'], twin: ['saved-line', 'reports', 'run-status'] });
  assert.deepEqual(nearFrames(at('/sim?tab=viz')), { run: ['viz'], twin: ['saved-line', 'viz', 'run-status'] });
});
