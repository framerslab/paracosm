/**
 * What a run takes from Settings on a server of one's own, whose .env may hold
 * the only keys there are: the provider follows a key that server holds, and
 * web search runs on a search key it holds. The hosted demo's own keys count
 * for neither. The cases on a visitor's key are in settings-model-tiers.test.ts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROFILE, modelAddress, runProvider, searchHeldBy, type ServerKeys } from '../../src/dashboard/src/components/settings/runChoices.js';
import { chosenRunFields } from '../../src/dashboard/src/components/quickstart/first-screen/effectiveLaunch.js';

/** A server of one's own whose .env holds these keys and no other. */
const ownServer = (...held: Array<'openai' | 'anthropic' | 'serper' | 'tavily' | 'firecrawl' | 'brave' | 'cohere'>): ServerKeys => ({
  hostedDemo: false,
  keys: Object.fromEntries((['openai', 'anthropic', 'serper', 'tavily', 'firecrawl', 'brave', 'cohere'] as const).map(key => [key, held.includes(key)])),
});

test('with no key in this tab, a run goes to the provider the server holds a key for', () => {
  for (const [chosen, server, goesTo] of [
    [undefined, ownServer('anthropic'), 'anthropic'],
    ['openai', ownServer('anthropic'), 'anthropic'],
    ['anthropic', ownServer('openai'), 'openai'],
    // Both or neither held, or the server has not said: the one chosen, OpenAI until one is.
    ['anthropic', ownServer('openai', 'anthropic'), 'anthropic'],
    [undefined, ownServer('openai', 'anthropic'), 'openai'],
    ['anthropic', ownServer(), 'anthropic'],
    ['anthropic', {}, 'anthropic'],
    // A model on this computer needs no key.
    ['ollama', ownServer('openai'), 'ollama'],
    // The hosted demo's own keys are not the visitor's.
    ['openai', { ...ownServer('anthropic'), hostedDemo: true }, 'openai'],
  ] as const) {
    assert.equal(runProvider({ provider: chosen }, {}, server), goesTo, `${chosen} ${JSON.stringify(server)}`);
  }
  // A key in this tab decides over the server's.
  assert.equal(runProvider({}, { openai: 'made-up-key' }, ownServer('anthropic')), 'openai');

  // So the run is posted to that provider, with that provider's changed roles alone.
  const roles = { openai: { roles: { judge: 'gpt-6.2-sol' } }, anthropic: { roles: { judge: 'claude-opus-5-5' } } };
  const settings = { overrides: {}, lastLaunch: null, choice: { provider: 'openai', byProvider: roles } };
  assert.deepEqual(chosenRunFields(ownServer('anthropic'), settings), { provider: 'anthropic', models: { judge: 'claude-opus-5-5' } });
});

test('web search runs on any search key a server of one’s own holds, and never on the hosted demo’s', () => {
  const settings = { overrides: { openai: 'made-up-key' }, lastLaunch: null, choice: { webSearch: true } };
  for (const key of ['serper', 'tavily', 'firecrawl', 'brave'] as const) {
    assert.equal(searchHeldBy({}, {}, ownServer('openai', key)), null, key);
    assert.equal(chosenRunFields(ownServer(key), settings).liveSearch, true, key);
    const hosted = { ...ownServer(key), hostedDemo: true };
    assert.equal(searchHeldBy({}, settings.overrides, hosted), 'key', `${key} on the hosted demo`);
    assert.equal(chosenRunFields(hosted, settings).liveSearch, false, `${key} on the hosted demo`);
  }
  // Cohere ranks what the others find, and a server with no search key finds nothing.
  assert.equal(searchHeldBy({}, {}, ownServer('openai', 'cohere')), 'key');
  assert.equal(searchHeldBy({}, { cohere: 'made-up-key' }, ownServer()), 'key');
  assert.equal(chosenRunFields(ownServer('openai'), settings).liveSearch, false);
  // A blank or masked key in this tab is none.
  assert.equal(searchHeldBy({}, { serper: 'sk-...' }, ownServer()), 'key');
  assert.equal(searchHeldBy({}, { tavily: 'made-up-key' }, ownServer()), null);
});

test('what keeps a run from searching is said by its first cause, and a server that has not answered holds nothing back', () => {
  const hosted: ServerKeys = { hostedDemo: true, keys: { serper: true } };
  assert.equal(searchHeldBy({ profileId: 'deterministic_first' }, { serper: 'made-up-key' }, hosted), 'free');
  assert.equal(searchHeldBy({ profileId: 'deterministic_first' }, {}, ownServer('serper')), 'profile');
  assert.equal(searchHeldBy({ profileId: DEFAULT_PROFILE }, {}, ownServer('serper')), null);
  assert.equal(searchHeldBy({}, {}, {}), null);
});

test('modelAddress writes a short address out in full and refuses what is none', () => {
  assert.equal(modelAddress('localhost:11434'), 'http://localhost:11434');
  assert.equal(modelAddress(' https://gpu-box:11434 '), 'https://gpu-box:11434');
  assert.equal(modelAddress(' '), '');
  assert.equal(modelAddress('not an address'), null);
  assert.equal(modelAddress('ftp://gpu-box'), null);
});
