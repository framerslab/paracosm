import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createChatPlaceHref,
  createDashboardTabHref,
  readChatPlace,
  createRunSectionHref,
  createRunSettingsHref,
  createScenarioLeadersHref,
  createSettingsKeyHref,
  createToolLogHref,
  createWatchTurnHref,
  savedRunPlayHref,
  watchPlayFromHref,
  watchFocusFromHref,
  createWatchFocusHref,
  watchTurnFromHref,
  getDashboardTabFromHref,
  getRunSectionFromHref,
  movedRunSettingsHref,
  requestsRunLeadersFocus,
  requestsRunSettingsFocus,
  requestsSettingsKeyFocus,
  resolveSetupRedirectHref,
  settingsKeyFocusField,
  withoutUnknownRunSection,
  withoutWatchTurn,
} from './tab-routing.js';

test('getDashboardTabFromHref prefers the query-param tab contract', () => {
  assert.equal(
    getDashboardTabFromHref('http://localhost:3456/sim?tab=settings'),
    'settings',
  );
});

test('getDashboardTabFromHref still supports legacy hash routing', () => {
  assert.equal(
    getDashboardTabFromHref('http://localhost:3456/sim#reports'),
    'reports',
  );
});

test('createDashboardTabHref rewrites the current URL to the requested tab', () => {
  assert.equal(
    createDashboardTabHref('http://localhost:3456/sim?tab=settings#legacy', 'sim'),
    'http://localhost:3456/sim?tab=sim',
  );
});

test('resolveSetupRedirectHref promotes successful setup redirects into the sim tab', () => {
  assert.equal(
    resolveSetupRedirectHref('http://localhost:3456/sim?tab=settings', '/sim'),
    'http://localhost:3456/sim?tab=sim',
  );
});

test('createToolLogHref opens the Event Log on one actor\'s tool by its whole name, and drops the old log filters', () => {
  const href = 'http://localhost:3456/sim?replay=abc&tab=sim&logQuery=old&logTypes=decision_made&logLeader=Dietrich%20Voss&logTurnMin=1&logTurnMax=2#log=other';
  const url = new URL(createToolLogHref(href, 'mars_landing_site_score', 'Aria Chen'));
  assert.equal(url.searchParams.get('replay'), 'abc');
  assert.equal(url.searchParams.get('tab'), 'settings');
  assert.equal(url.searchParams.get('sub'), 'log');
  assert.equal(url.searchParams.get('logLeader'), 'Aria Chen');
  for (const key of ['logQuery', 'logTypes', 'logTurnMin', 'logTurnMax']) assert.equal(url.searchParams.has(key), false, key);
  assert.equal(url.hash, '#log=mars_landing_site_score&logExact=1');
});

test('createToolLogHref with no actor leaves the log on every actor', () => {
  const url = new URL(createToolLogHref('http://localhost:3456/sim?tab=reports&logLeader=Aria%20Chen', 'habitat_pressure_check'));
  assert.equal(url.searchParams.has('logLeader'), false);
  assert.equal(url.hash, '#log=habitat_pressure_check&logExact=1');
});

test('a key link names the field of the provider that refused the key', () => {
  const watch = 'http://localhost:3456/sim?tab=sim&sub=log#log=x';
  const openai = createSettingsKeyHref(watch);
  assert.equal(openai, 'http://localhost:3456/sim?tab=settings&focus=api-key');
  assert.equal(settingsKeyFocusField(openai), 'openai');
  assert.equal(createSettingsKeyHref(watch, 'openai'), openai);
  const anthropic = createSettingsKeyHref(watch, 'anthropic');
  assert.equal(anthropic, 'http://localhost:3456/sim?tab=settings&focus=api-key-anthropic');
  assert.equal(settingsKeyFocusField(anthropic), 'anthropic');
  assert.equal(requestsSettingsKeyFocus(anthropic), true);
  // The Run tab's add-key fragment still names OpenAI's field; another tab names none.
  assert.equal(settingsKeyFocusField('http://localhost:3456/sim#key-openai'), 'openai');
  assert.equal(settingsKeyFocusField('http://localhost:3456/sim?tab=settings#key-anthropic'), 'anthropic');
  assert.equal(settingsKeyFocusField('http://localhost:3456/sim?tab=sim&focus=api-key'), null);
  assert.equal(requestsSettingsKeyFocus('http://localhost:3456/sim?tab=settings'), false);
});

test('Watch turn addresses survive tab changes and preserve the replay and other route state', () => {
  const href = 'http://localhost:3456/sim?replay=run&tab=sim&watchPlace=2#evidence';
  const selected = createWatchTurnHref(href, 3);
  assert.equal(selected, 'http://localhost:3456/sim?replay=run&tab=sim&watchPlace=2&watchTurn=3#evidence');
  assert.equal(watchTurnFromHref(createDashboardTabHref(selected, 'viz')), 3);
  assert.equal(createWatchTurnHref(selected, null), href);
  assert.equal(watchTurnFromHref(createWatchTurnHref(href, 'end')), 'end');
  for (const invalid of ['0', '1.5', '-1', '01', '101', '1e1', 'NaN']) {
    assert.equal(watchTurnFromHref(href.replace('#', '&watchTurn=' + invalid + '#')), null, invalid);
  }
});

test('a saved run opened on Watch with no turn plays from turn 1; a named turn, another tab or a live run keep their address', () => {
  const shared = 'http://localhost:3456/sim?replay=abc&tab=sim#top';
  const played = savedRunPlayHref(shared);
  assert.equal(played, 'http://localhost:3456/sim?replay=abc&tab=sim&watchTurn=1&watchPlay=1#top');
  assert.equal(watchTurnFromHref(played!), 1);
  assert.equal(watchPlayFromHref(played!), true);
  assert.equal(savedRunPlayHref(played!), null);
  assert.equal(savedRunPlayHref('http://localhost:3456/sim?replay=abc&tab=sim&watchTurn=4'), null);
  assert.equal(savedRunPlayHref('http://localhost:3456/sim?replay=abc&tab=sim&watchTurn=end'), null);
  assert.equal(savedRunPlayHref('http://localhost:3456/sim?replay=abc&tab=reports'), null);
  assert.equal(savedRunPlayHref('http://localhost:3456/sim?replay=abc&tab=viz'), null);
  assert.equal(savedRunPlayHref('http://localhost:3456/sim?tab=sim'), null);
});

test("an address Watch's playhead moved to another turn is the same address to the other tabs; another person or run is not", () => {
  // Chat chose Mira in a run that played from turn 1; the run reached its end while Chat stayed open.
  const left = createChatPlaceHref('http://localhost:3456/sim?replay=abc&tab=chat&watchTurn=1&watchPlay=1', { run: null, colony: 0, agent: 'mira-okafor' });
  const played = createWatchTurnHref(left, 'end');
  assert.notEqual(played, left);
  assert.equal(withoutWatchTurn(played), withoutWatchTurn(left));
  assert.equal(withoutWatchTurn(left), withoutWatchTurn(createWatchTurnHref(left, null)));
  // Another person, colony or saved run is another address.
  assert.notEqual(withoutWatchTurn(createChatPlaceHref(played, { run: null, colony: 0, agent: 'aria-chen' })), withoutWatchTurn(left));
  assert.notEqual(withoutWatchTurn(createChatPlaceHref(played, { run: null, colony: 1, agent: 'mira-okafor' })), withoutWatchTurn(left));
  assert.notEqual(withoutWatchTurn(played.replace('replay=abc', 'replay=xyz')), withoutWatchTurn(left));
  // The hash and the rest of the address stay.
  assert.equal(withoutWatchTurn('http://localhost:3456/sim?tab=sim&watchTurn=3&watchPlace=2#top'), 'http://localhost:3456/sim?tab=sim&watchPlace=2#top');
});

test('the Settings recovery address preserves a held turn and its existing focus suffix', () => {
  const watch = 'http://localhost:3456/sim?replay=abc&tab=sim&watchTurn=3';
  const settings = createSettingsKeyHref(watch, 'anthropic');
  assert.equal(settings, 'http://localhost:3456/sim?replay=abc&watchTurn=3&tab=settings&focus=api-key-anthropic');
  assert.equal(watchTurnFromHref(settings), 3);
  assert.equal(settingsKeyFocusField(settings), 'anthropic');
});

test('the Run tab opens Digital twin for make=twin and Simulation for every other address', () => {
  assert.equal(getRunSectionFromHref('http://localhost:3456/sim'), 'simulation');
  assert.equal(getRunSectionFromHref('http://localhost:3456/sim?tab=quickstart'), 'simulation');
  assert.equal(getRunSectionFromHref('http://localhost:3456/sim?tab=quickstart&make=twin'), 'twin');
  assert.equal(getRunSectionFromHref('http://localhost:3456/sim?make=twin'), 'twin');
  assert.equal(getRunSectionFromHref('http://localhost:3456/sim?tab=quickstart&make=Twin'), 'simulation');
  assert.equal(getRunSectionFromHref('http://localhost:3456/sim?tab=quickstart&make=%3Cscript%3E'), 'simulation');
  // Another tab has no Run section in view.
  assert.equal(getRunSectionFromHref('http://localhost:3456/sim?tab=sim&make=twin'), 'simulation');
});

test('a Run section\'s address keeps the landing prompt, the replay and the scenario', () => {
  const landing = 'http://localhost:3456/sim?prompt=A%20colony%20on%20Mars&replay=abc&scenario=mars';
  const twin = new URL(createRunSectionHref(landing, 'twin'));
  assert.equal(twin.searchParams.get('tab'), 'quickstart');
  assert.equal(twin.searchParams.get('make'), 'twin');
  assert.equal(twin.searchParams.get('prompt'), 'A colony on Mars');
  assert.equal(twin.searchParams.get('replay'), 'abc');
  assert.equal(twin.searchParams.get('scenario'), 'mars');
  const simulation = new URL(createRunSectionHref(twin.toString(), 'simulation'));
  assert.equal(simulation.searchParams.has('make'), false);
  assert.equal(simulation.searchParams.get('prompt'), 'A colony on Mars');
  assert.equal(simulation.searchParams.get('replay'), 'abc');
  assert.equal(getRunSectionFromHref(simulation.toString()), 'simulation');
});

test('an unknown make value leaves the address with the rest of it kept', () => {
  const cleaned = withoutUnknownRunSection('http://localhost:3456/sim?tab=quickstart&make=bogus&prompt=Hello&replay=abc');
  assert.ok(cleaned);
  const url = new URL(cleaned);
  assert.equal(url.searchParams.has('make'), false);
  assert.equal(url.searchParams.get('tab'), 'quickstart');
  assert.equal(url.searchParams.get('prompt'), 'Hello');
  assert.equal(url.searchParams.get('replay'), 'abc');
  assert.equal(withoutUnknownRunSection('http://localhost:3456/sim?tab=quickstart&make=twin'), null);
  assert.equal(withoutUnknownRunSection('http://localhost:3456/sim?prompt=Hello'), null);
  assert.equal(new URL(withoutUnknownRunSection('http://localhost:3456/sim?tab=reports&make=twin')!).searchParams.has('make'), false);
});

test('leaving the Run tab drops its section; Run settings opens the run’s figures on Run, from their old address in Settings too', () => {
  const watch = new URL(createDashboardTabHref('http://localhost:3456/sim?tab=quickstart&make=twin&prompt=Hello', 'sim'));
  assert.equal(watch.searchParams.has('make'), false);
  assert.equal(watch.searchParams.get('prompt'), 'Hello');
  assert.equal(new URL(createDashboardTabHref('http://localhost:3456/sim?tab=quickstart&make=twin', 'quickstart')).searchParams.get('make'), 'twin');
  const settings = createRunSettingsHref('http://localhost:3456/sim?tab=quickstart&make=twin');
  assert.equal(settings, 'http://localhost:3456/sim?tab=quickstart&focus=run-settings');
  assert.equal(requestsRunSettingsFocus(settings), true);
  assert.equal(getDashboardTabFromHref(settings), 'quickstart');
  assert.equal(settingsKeyFocusField(settings), null);
  assert.equal(movedRunSettingsHref(settings), null);
  const old = 'http://localhost:3456/sim?tab=settings&focus=run-settings&scenario=lunar-outpost';
  assert.equal(getDashboardTabFromHref(old), 'quickstart');
  assert.equal(movedRunSettingsHref(old), 'http://localhost:3456/sim?tab=quickstart&scenario=lunar-outpost&focus=run-settings');
  assert.equal(movedRunSettingsHref('http://localhost:3456/sim?tab=settings&focus=api-key'), null);
});

test('Change one thing opens another scenario on Run’s leaders, and the ask leaves with the tab', () => {
  assert.equal(createScenarioLeadersHref('lunar-outpost'), '/sim/scenario/lunar-outpost?focus=leaders');
  assert.equal(createScenarioLeadersHref('lunar-outpost', 2), '/sim/scenario/lunar-outpost?focus=leaders');
  assert.equal(createScenarioLeadersHref('lunar-outpost', 5), '/sim/scenario/lunar-outpost?focus=leaders&size=5');
  // A visitor's own scenario can carry any id: it stays one part of the path.
  assert.equal(createScenarioLeadersHref('my town/2?start=1'), '/sim/scenario/my%20town%2F2%3Fstart%3D1?focus=leaders');
  // What the server's answer opens: the Run tab on that scenario, the ask kept.
  const answered = 'http://localhost:3456/sim?focus=leaders&tab=quickstart&pick=lunar-outpost';
  assert.equal(requestsRunLeadersFocus(answered), true);
  assert.equal(requestsRunSettingsFocus(answered), false);
  assert.equal(settingsKeyFocusField(answered), null);
  assert.equal(requestsRunLeadersFocus('http://localhost:3456/sim?tab=reports&focus=leaders'), false);
  assert.equal(requestsRunLeadersFocus('http://localhost:3456/sim?tab=quickstart'), false);
  assert.equal(new URL(createDashboardTabHref(answered, 'sim')).searchParams.has('focus'), false);
});

test('a scenario and a view in the address belong to the tab that wrote them', () => {
  const at = (href: string, tab: Parameters<typeof createDashboardTabHref>[1]) => new URL(createDashboardTabHref(href, tab)).searchParams;
  // Between two other tabs both pass, as a key link's way back to Run needs.
  const backToRun = at('http://localhost:3456/sim?scenario=lunar-outpost&size=2&tab=settings', 'quickstart');
  assert.equal(backToRun.get('scenario'), 'lunar-outpost');
  assert.equal(backToRun.get('size'), '2');
  assert.equal(at('http://localhost:3456/sim?tab=library&view=gallery&scenario=mars-genesis', 'reports').get('view'), 'gallery');
  assert.equal(at('http://localhost:3456/sim?tab=library&view=gallery&scenario=mars-genesis', 'reports').get('scenario'), 'mars-genesis');
  // The scenario open in Studio's creator and its view leave the address with the Studio tab.
  const leaving = at('http://localhost:3456/sim?tab=studio&scenario=my-scenario&view=json', 'library');
  assert.equal(leaving.get('scenario'), null);
  assert.equal(leaving.get('view'), null);
  // Another tab's scenario opens nothing in the creator, and its own view is kept for the way back.
  const entering = at('http://localhost:3456/sim?tab=library&scenario=mars-genesis&view=gallery', 'studio');
  assert.equal(entering.get('scenario'), null);
  assert.equal(entering.get('view'), 'gallery');
  // On the Studio tab itself both stay.
  const staying = at('http://localhost:3456/sim?tab=studio&scenario=my-scenario&view=json', 'studio');
  assert.equal(staying.get('scenario'), 'my-scenario');
  assert.equal(staying.get('view'), 'json');
  // An address with no tab named is the Run tab's.
  assert.equal(at('http://localhost:3456/sim?scenario=lunar-outpost', 'sim').get('scenario'), 'lunar-outpost');
  assert.equal(at('http://localhost:3456/sim?scenario=lunar-outpost', 'studio').get('scenario'), null);
});

test('the address names who Chat shows: run, colony and agent, and no other tab keeps them', () => {
  const chosen = createChatPlaceHref('https://paracosm.test/sim?tab=quickstart&scenario=mars-genesis#faq', {
    run: 'example', colony: 0, agent: 'col-erik-lindqvist',
  });
  assert.equal(chosen, 'https://paracosm.test/sim?tab=chat&scenario=mars-genesis&run=example&colony=1&agent=col-erik-lindqvist');
  assert.deepEqual(readChatPlace(chosen), { run: 'example', colony: 0, agent: 'col-erik-lindqvist' });

  // The same place is the same address, whatever the address was.
  const again = createChatPlaceHref('https://paracosm.test/sim?agent=col-born-2037-1263&colony=2&run=live&tab=chat&scenario=mars-genesis', {
    run: 'example', colony: 0, agent: 'col-erik-lindqvist',
  });
  assert.equal(again, chosen);

  // Nobody chosen: the run and the colony alone. A saved run keeps its own name in the address.
  const nobody = createChatPlaceHref('https://paracosm.test/sim?replay=694fff92&tab=chat&colony=1&agent=col-erik-lindqvist', { run: null, colony: 1, agent: null });
  assert.equal(nobody, 'https://paracosm.test/sim?replay=694fff92&tab=chat&colony=2');
  assert.deepEqual(readChatPlace(nobody), { run: null, colony: 1, agent: null });

  // Leaving Chat takes the three values out; the rest of the address stays.
  assert.equal(
    createDashboardTabHref('https://paracosm.test/sim?replay=694fff92&tab=chat&run=example&colony=2&agent=col-erik-lindqvist', 'sim'),
    'https://paracosm.test/sim?replay=694fff92&tab=sim',
  );
});

test('an address that names no place, or names one badly, reads as none', () => {
  assert.deepEqual(readChatPlace('https://paracosm.test/sim?tab=chat'), { run: null, colony: null, agent: null });
  assert.deepEqual(readChatPlace('https://paracosm.test/sim?tab=chat&run=&colony=&agent='), { run: null, colony: null, agent: null });
  for (const colony of ['0', '-1', 'two', '1.5', '1e3', '99999']) {
    assert.equal(readChatPlace(`https://paracosm.test/sim?tab=chat&colony=${colony}`).colony, null, colony);
    // A colony named badly is not a colony left unnamed: nobody is looked for in another.
    assert.equal(readChatPlace(`https://paracosm.test/sim?tab=chat&colony=${colony}`).badColony, true, colony);
  }
  assert.equal(readChatPlace('https://paracosm.test/sim?tab=chat&agent=col-erik-lindqvist').badColony, undefined);
  assert.equal(readChatPlace('https://paracosm.test/sim?tab=chat&colony=').badColony, undefined);
  assert.equal(readChatPlace('https://paracosm.test/sim?tab=chat&colony=300').colony, 299);
  // A person's id is read as it was written.
  assert.equal(readChatPlace('https://paracosm.test/sim?tab=chat&agent=col-born-2066-8807').agent, 'col-born-2066-8807');
  assert.equal(readChatPlace(createChatPlaceHref('https://paracosm.test/sim', { run: null, colony: null, agent: 'a b&c=d' })).agent, 'a b&c=d');
});

test('what Edit this scenario asks of Studio stays on Studio', () => {
  const asked = 'https://x.test/sim?tab=studio&edit=mars-genesis&from=watch&played=none&replay=run-1';
  assert.equal(createDashboardTabHref(asked, 'sim'), 'https://x.test/sim?tab=sim&replay=run-1');
  assert.equal(new URL(createDashboardTabHref(asked, 'studio')).searchParams.get('edit'), 'mars-genesis');
});

test('the focus view is one key of the address, kept beside the run and its turn', () => {
  const at = 'https://paracosm.agentos.sh/sim?tab=sim&replay=abc&watchTurn=3';
  assert.equal(watchFocusFromHref(at), false);
  const focused = createWatchFocusHref(at, true);
  assert.equal(focused, 'https://paracosm.agentos.sh/sim?tab=sim&replay=abc&watchTurn=3&watchFocus=1');
  assert.equal(watchFocusFromHref(focused), true);
  assert.equal(createWatchFocusHref(focused, false), at);
  assert.equal(watchFocusFromHref(at.replace('watchTurn=3', 'watchFocus=yes')), false);
});
