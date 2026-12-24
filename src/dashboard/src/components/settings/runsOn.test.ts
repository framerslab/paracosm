/**
 * Whose key the next run goes out on, as Settings says it in its status, its
 * rows and its sentences. Each case is a choice, the keys of a tab and what
 * the server said of itself, with the words the person reads.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { providerLabel, type ListedProvider } from './providers.js';
import { canUse, inUse, runsOn, runsUse, type SettingsServer } from './runsOn.js';

const OLLAMA: ListedProvider = { id: 'ollama', label: 'Ollama', local: true, needsKey: false, urlEnv: 'OLLAMA_BASE_URL', defaultBaseUrl: 'http://localhost:11434', urlSet: false };
const GROQ: ListedProvider = { id: 'groq', label: 'Groq', local: false, needsKey: true, keyEnv: 'GROQ_API_KEY', keySet: false };
const hosted: SettingsServer = { status: 'ready', hostedDemo: true, keys: { openai: true } };
/** A server of one's own, which says of each key whether it holds it. */
const own = (held: SettingsServer['keys'] = {}, providers: ListedProvider[] = [OLLAMA, GROQ]): SettingsServer =>
  ({ status: 'ready', hostedDemo: false, keys: { openai: false, anthropic: false, ...held }, providers });
const OPENAI = { openai: 'made-up-openai-key' };
const BOTH = { ...OPENAI, anthropic: 'made-up-anthropic-key' };

type Choice = Parameters<typeof runsOn>[0];
type Keys = Parameters<typeof runsOn>[1];
interface More { refused?: boolean; noneLeft?: boolean }

const said = (choice: Choice, overrides: Keys, server: SettingsServer, more: More = {}) =>
  runsUse(runsOn(choice, overrides, server), { label: id => providerLabel(id, server.providers), ...more });

test('the status says whose key the next run uses, in every state of a tab and a server', () => {
  const cases: ReadonlyArray<[words: string, choice: Choice, overrides: Keys, server: SettingsServer, more?: More]> = [
    ['Free runs use our key', {}, {}, hosted],
    ['No free run left today', {}, {}, hosted, { noneLeft: true }],
    ['Runs use your OpenAI key', {}, OPENAI, hosted],
    ['Runs use your OpenAI key', {}, OPENAI, hosted, { noneLeft: true }],
    ['OpenAI refused your key', {}, OPENAI, hosted, { refused: true }],
    ['Runs use your Anthropic key', { provider: 'anthropic' }, BOTH, hosted],
    // A lone key decides, whatever was chosen before; a blank or a masked one is no key.
    ['Runs use your OpenAI key', { provider: 'anthropic' }, OPENAI, hosted],
    ['Free runs use our key', {}, { openai: 'sk-...' }, hosted],
    ['Runs use this server’s OpenAI key', {}, {}, own({ openai: true })],
    ['Runs use this server’s Anthropic key', {}, {}, own({ anthropic: true })],
    ['No key, so runs cannot start', {}, {}, own()],
    ['No key, so runs cannot start', { provider: 'groq' }, OPENAI, own()],
    ['Runs use this server’s Groq key', { provider: 'groq' }, {}, own({}, [{ ...GROQ, keySet: true }])],
    ['Runs use claude-cli', { provider: 'claude-cli' }, {}, own({}, [{ id: 'claude-cli', label: 'claude-cli', local: false, needsKey: false }])],
    // Until the server has said whose keys it holds, only a key of the tab's own is known.
    ['', {}, {}, { status: 'loading' }],
    ['', {}, {}, { status: 'error' }],
    ['Runs use your OpenAI key', {}, OPENAI, { status: 'loading' }],
  ];
  for (const [words, choice, overrides, server, more] of cases) {
    assert.equal(said(choice, overrides, server, more), words, JSON.stringify([choice, overrides, server]));
  }
});

test('a model on a computer is said to be on this one only where that is known', () => {
  const at = (baseUrl: string | undefined, listed: Partial<ListedProvider> = {}) =>
    said({ provider: 'ollama', byProvider: { ollama: { baseUrl } } }, OPENAI, own({ openai: true }, [{ ...OLLAMA, ...listed }]));
  assert.equal(at('http://localhost:11434'), 'Runs use Ollama on this computer');
  assert.equal(at('localhost:11434'), 'Runs use Ollama on this computer');
  assert.equal(at('http://192.168.1.20:11434'), 'Runs use Ollama at 192.168.1.20');
  assert.equal(at(undefined), 'Runs use Ollama on this computer');
  // The server's own variable names an address the page is not told, and an answer without the fact names none.
  assert.equal(at(undefined, { urlSet: true }), 'Runs use Ollama');
  assert.equal(at('', { urlSet: undefined }), 'Runs use Ollama');
  assert.equal(at('not an address'), 'Runs use Ollama');
});

test('Use for runs is offered where pressing it would send the runs there', () => {
  const offered = (id: string, choice: Choice, overrides: Keys, server: SettingsServer) => canUse(id, choice, overrides, server);
  assert.equal(offered('anthropic', {}, BOTH, hosted), true);
  assert.equal(offered('openai', {}, BOTH, hosted), false, 'it is in use');
  assert.equal(offered('openai', { provider: 'anthropic' }, BOTH, hosted), true);
  // The hosted demo offers it on no row with no key.
  assert.equal(offered('anthropic', {}, OPENAI, hosted), false);
  assert.equal(offered('openai', {}, {}, hosted), false);
  // On a server of one's own its key counts, except where the tab's one key sends every run to its own provider.
  assert.equal(offered('openai', { provider: 'ollama' }, {}, own({ openai: true })), true);
  assert.equal(offered('anthropic', {}, {}, own({ openai: true, anthropic: true })), true);
  assert.equal(offered('openai', {}, { anthropic: 'made-up-anthropic-key' }, own({ openai: true })), false);
  assert.equal(offered('anthropic', { provider: 'ollama' }, {}, own({ openai: true })), false);
});

test('one row is in use, and none while nobody’s key is there or the free runs are the host’s', () => {
  const used = (choice: Choice, overrides: Keys, server: SettingsServer) =>
    ['openai', 'anthropic', 'ollama', 'groq'].filter(id => inUse(runsOn(choice, overrides, server), id));
  assert.deepEqual(used({}, BOTH, hosted), ['openai']);
  assert.deepEqual(used({}, {}, hosted), []);
  assert.deepEqual(used({}, {}, own()), []);
  assert.deepEqual(used({ provider: 'ollama' }, OPENAI, own({ openai: true })), ['ollama']);
  assert.deepEqual(used({ provider: 'groq' }, {}, own({}, [OLLAMA, { ...GROQ, keySet: true }])), ['groq']);
});
