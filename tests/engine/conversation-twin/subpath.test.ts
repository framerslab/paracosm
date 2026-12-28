/**
 * What `paracosm/conversation-twin` exports, and what importing it loads.
 * `npm run check:package` imports the packed subpath and lists the modules
 * Node loads; the second test here reads the same rule from the sources.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { it } from 'node:test';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const { exports } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8')) as {
  exports: Record<string, { import: string; types: string }>;
};
const ENTRY = exports['./conversation-twin'];

/** The source a built file comes from. */
const sourceOf = (built: string) => join(ROOT, built.replace(/^\.\/dist\//, 'src/').replace(/\.js$/, '.ts'));

it('exports every documented name', async () => {
  assert.equal(ENTRY.types, ENTRY.import.replace(/\.js$/, '.d.ts'));
  const loaded = (await import(pathToFileURL(sourceOf(ENTRY.import)).href)) as Record<string, unknown>;
  const names = [
    // The person, the plan and the profile sampler
    'ConversationPlanSchema', 'ConversationTwinSchema', 'DEFAULT_GRID_24', 'DEFAULT_MAX_TRIES',
    'EMOTIONALITY_SEX_DIFFERENCE_2009', 'IPIP_HEXACO_NORM_2007', 'MINI_IPIP_NORM_2011',
    'conversationTwinFromSubject', 'sampleTwinProfiles', 'strikesFromPatience',
    // Cues and the block that says who the person is
    'CONVERSATION_DROP_ORDER', 'buildCueLine', 'buildPersonaBlock', 'hexacoChatUserModel', 'pickCues',
    'traitModelRegistry', 'traitZone',
    // Items, scores and statistics
    'AGENT_NAME_SLOT', 'FIDELITY_ANCHORS', 'ITEM_LABELS', 'ITEM_LICENCES', 'ItemSchema', 'instruments',
    'inventoryScale', 'itemProblems', 'scaleReliability', 'scoreInventory', 'scoreQuestionnaire', 'traitFidelityReport',
    // The runner
    'ConversationRecordSchema', 'DEFAULT_BLOCK_CAP', 'KEPT_OUT_OF_PROMPTS', 'PROMPT_TEMPLATES', 'TWIN_CALL_PURPOSES',
    'TWIN_STATE_VERSION', 'TwinReplyInvalidError', 'TwinStateMismatchError', 'createConversationTwin',
    'runConversation', 'runPairedConversations',
  ];
  assert.deepEqual(Object.keys(loaded).sort(), [...names].sort());
  for (const name of names) assert.notEqual(loaded[name], undefined, name);
});

it('imports nothing outside the package but zod and two parts of Node, and never the package root', () => {
  // Imports and re-exports that are more than types, each with the module it names.
  const imported = /^(?:import|export)\s+(?!type\b)(?:[^'";]*?\bfrom\s+)?'([^']+)'/gm;
  const seen = new Set<string>();
  const outside = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(file, 'utf-8');
    assert.doesNotMatch(text, /\bprocess\.env\b|\bimport\(/, relative(ROOT, file));
    for (const [, name] of text.matchAll(imported)) {
      if (!name.startsWith('.')) outside.add(name);
      else visit(resolve(dirname(file), name.replace(/\.js$/, '.ts')));
    }
  };
  visit(sourceOf(ENTRY.import));
  assert.deepEqual([...outside].sort(), ['node:crypto', 'node:module', 'zod']);
  const files = [...seen].map((file) => relative(ROOT, file)).sort();
  assert.ok(files.includes('src/engine/conversation-twin/index.ts'));
  assert.ok(files.every((file) => existsSync(join(ROOT, file))));
  // The runner's folder, the engine, and one helper that sorts JSON keys.
  assert.deepEqual(
    files.filter((file) => !/^src\/(?:engine|runtime\/conversation-twin)\//.test(file)), ['src/runtime/io/canonical-json.ts'],
  );
});
