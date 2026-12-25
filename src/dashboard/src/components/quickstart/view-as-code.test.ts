import test from 'node:test';
import assert from 'node:assert/strict';

import { recipeLanguages, renderTsRecipe, renderCurlRecipe, type RecipeInput } from './view-as-code.js';

// baseInput uses the dashboard's default actor count (2). Tests that
// need to assert the "non-default" branch in renderCurlRecipe pass an
// explicit override (5).
const baseInput: RecipeInput = {
  seedText: 'A coastal mayor must evacuate.',
  actorCount: 2,
};

test('renderTsRecipe: base case — emits v0.9 runMany with brief + count', () => {
  const out = renderTsRecipe(baseInput);
  assert.match(out, /^import \{ runMany \} from 'paracosm';/m);
  assert.match(out, /const \{ runs \} = await runMany\(/);
  assert.match(out, /`A coastal mayor must evacuate\.`/);
  assert.match(out, /\{ count: 2 \}/);
  assert.match(out, /runs\.forEach\(\(\{ actor, artifact \}\)/);
  // Old v0.8 shape is gone:
  assert.ok(!out.includes('paracosm/world-model'), 'no v0.8 subpath');
  assert.ok(!out.includes('WorldModel.fromPrompt'), 'no v0.8 factory');
  assert.ok(!out.includes('wm.quickstart'), 'no v0.8 quickstart');
});

test('renderTsRecipe: escapes literal backticks in brief', () => {
  const out = renderTsRecipe({ seedText: 'price is `$14`/mo', actorCount: 3 });
  assert.ok(out.includes('`price is \\`$14\\`/mo`'), out);
});

test('renderTsRecipe: escapes ${ template-literal interpolation in brief', () => {
  const out = renderTsRecipe({ seedText: 'cost ${burn}', actorCount: 3 });
  assert.ok(out.includes('`cost \\${burn}`'), out);
});

test('renderTsRecipe: escapes literal backslash in brief, preserves newlines', () => {
  const out = renderTsRecipe({ seedText: 'path C:\\users\nbreak', actorCount: 3 });
  assert.ok(out.includes('`path C:\\\\users\nbreak`'), out);
});

// v0.9 runMany doesn't surface domainHint at the top level — visitors
// fold domain context directly into the brief. Tests for the v0.8
// `domainHint:` emission were removed alongside the refactor.

test('renderTsRecipe: emits sourceUrl branch using new URL(...)', () => {
  const out = renderTsRecipe({ ...baseInput, sourceUrl: 'https://example.com/article' });
  assert.match(out, /new URL\('https:\/\/example\.com\/article'\)/);
});

test('renderTsRecipe: omits sourceUrl from brief branch', () => {
  const out = renderTsRecipe(baseInput);
  assert.ok(!out.includes('sourceUrl'));
  assert.ok(!out.includes('new URL'));
});

test('renderTsRecipe: the three-leader shortcut is unchanged', () => {
  assert.equal(renderTsRecipe({ ...baseInput, actorCount: 3 }), [
    '// Recreate this Quickstart run from your code.',
    "import { runMany } from 'paracosm';",
    '',
    'const { runs } = await runMany(',
    '  `A coastal mayor must evacuate.`,',
    '  { count: 3 },',
    ');',
    '',
    'runs.forEach(({ actor, artifact }) => console.log(actor.name, artifact.fingerprint));',
  ].join('\n'));
});

test('renderTsRecipe: six leaders still use runMany', () => {
  const out = renderTsRecipe({ ...baseInput, actorCount: 6 });
  assert.match(out, /await runMany\(/);
  assert.match(out, /\{ count: 6 \}/);
});

test('renderTsRecipe: 24 leaders use the SDK batch with the generated actors', () => {
  const out = renderTsRecipe({ ...baseInput, actorCount: 24 });
  assert.match(out, /WorldModel\.fromPrompt\(\{ seedText: `A coastal mayor must evacuate\.` \}\)/);
  assert.match(out, /const actors = await generateQuickstartActors\(wm\.scenario, 24\)/);
  assert.match(out, /wm\.batch\(\{\s*actors,/);
  // runBatch runs one leader at a time unless the call sets maxConcurrency.
  assert.match(out, /^  maxConcurrency: 8,$/m);
  assert.match(out, /^\/\/ runMany takes 2 to 6 leaders\./m);
  assert.doesNotMatch(out, /\brunMany\(/);
});

test('renderTsRecipe: a batch uses the source URL when the form has one', () => {
  const out = renderTsRecipe({ ...baseInput, actorCount: 24, sourceUrl: 'https://example.com/article' });
  assert.match(out, /WorldModel\.fromPrompt\(\{ seedText: '', sourceUrl: new URL\('https:\/\/example\.com\/article'\)\.toString\(\) \}\)/);
  assert.doesNotMatch(out, /A coastal mayor must evacuate/);
});

test('renderTsRecipe: empty seedText falls back to placeholder, recipe still copies as a recipe', () => {
  const out = renderTsRecipe({ seedText: '', actorCount: 3 });
  assert.match(out, /`<paste your scenario above>`/);
});

test('renderCurlRecipe: base case — POSTs to compile-from-seed with seedText only', () => {
  const out = renderCurlRecipe(baseInput);
  assert.match(out, /^# This compiles a typed ScenarioPackage from your prompt\./m);
  assert.match(out, /^curl -X POST https:\/\/paracosm\.agentos\.sh\/api\/quickstart\/compile-from-seed/m);
  assert.match(out, /-H 'Content-Type: application\/json'/);
  assert.match(out, /-d '\{"seedText":"A coastal mayor must evacuate\."\}'/);
});

test("renderCurlRecipe: escapes literal single quote in seedText via the sh-quote idiom", () => {
  // Pass actorCount=2 (the dashboard default) so the curl body stays
  // minimal — the test is asserting the sh-quote escape, not the
  // actorCount branch.
  const out = renderCurlRecipe({ seedText: "it's fine", actorCount: 2 });
  // JSON is `{"seedText":"it's fine"}`; shell wrap with `'...'` and the
  // single quote inside becomes `'\''`. Final emitted -d argument:
  // '{"seedText":"it'\''s fine"}'
  assert.ok(out.includes(`-d '{"seedText":"it'\\''s fine"}'`), out);
});

test('renderCurlRecipe: emits domainHint when present, actorCount when not default', () => {
  const out = renderCurlRecipe({ ...baseInput, domainHint: 'urban planning', actorCount: 5 });
  assert.match(out, /"domainHint":"urban planning"/);
  assert.match(out, /"actorCount":5/);
});

test('renderCurlRecipe: omits domainHint when blank, actorCount when default', () => {
  const out = renderCurlRecipe({ ...baseInput, domainHint: '   ' });
  assert.ok(!out.includes('domainHint'));
  assert.ok(!out.includes('actorCount'));
});

test('renderCurlRecipe: empty seedText falls back to placeholder', () => {
  const out = renderCurlRecipe({ seedText: '', actorCount: 3 });
  assert.match(out, /"seedText":"<paste your scenario above>"/);
});

// The two leaders Mars Genesis writes, as Run's scenario details give them: each with the unit of its place.
const marsLeaders = [
  { name: 'Aria Chen', archetype: 'The Visionary', unit: 'Colony Alpha', hexaco: { openness: 0.95 } },
  { name: 'Dietrich Voss', archetype: 'The Engineer', unit: 'Colony Beta', hexaco: { openness: 0.25 } },
];
const marsBuiltIn: RecipeInput = {
  seedText: '', actorCount: 2, scenarioId: 'mars-genesis', scenarioSource: 'builtin',
  serverUrl: 'https://paracosm.agentos.sh', leaders: marsLeaders,
};

test('a built-in the package exports runs from that export, with the leaders it writes', () => {
  assert.deepEqual(recipeLanguages(marsBuiltIn), ['ts', 'curl']);
  const out = renderTsRecipe(marsBuiltIn);
  assert.equal(out.split('\n')[0], "import { WorldModel, marsScenario as scenario } from 'paracosm';");
  assert.match(out, /^const wm = WorldModel\.fromScenario\(scenario\);$/m);
  assert.match(out, /"name": "Aria Chen"/);
  assert.match(out, /"unit": "Colony Beta"/);
  assert.match(out, /^  turns: scenario\.setup\.defaultTurns,$/m);
  assert.match(out, /wm\.batch/);
  // No file is read and no package is written out: the world is the package's own.
  assert.doesNotMatch(out, /readFile|ScenarioPackage|runMany/);
  assert.equal(
    renderTsRecipe({ ...marsBuiltIn, scenarioId: 'lunar-outpost' }).split('\n')[0],
    "import { WorldModel, lunarScenario as scenario } from 'paracosm';",
  );
});

test('a built-in run larger than the leaders it writes has the rest written for it', () => {
  const out = renderTsRecipe({ ...marsBuiltIn, actorCount: 4 });
  assert.equal(out.split('\n')[0], "import { WorldModel, generateQuickstartActors, marsScenario as scenario } from 'paracosm';");
  assert.match(out, /^const actors = await generateQuickstartActors\(scenario, 4\);$/m);
  assert.doesNotMatch(out, /Aria Chen/);
});

test('a scenario that runs on its server alone has a curl recipe and no TypeScript one', () => {
  // On the server's disk, compiled earlier, stored by a visitor, or a
  // built-in id the package does not export: no world to hold in code.
  const onTheServerAlone: RecipeInput[] = [
    { ...marsBuiltIn, scenarioId: 'atlas-lab', scenarioSource: 'disk' },
    { ...marsBuiltIn, scenarioId: 'harbour-evacuation', scenarioSource: 'compiled' },
    { ...marsBuiltIn, scenarioId: 'my-station', scenarioSource: 'memory' },
    { ...marsBuiltIn, scenarioSource: 'disk' },
    { ...marsBuiltIn, scenarioId: 'atlas-lab' },
    { ...marsBuiltIn, scenarioId: 'toString' },
  ];
  for (const state of onTheServerAlone) {
    assert.deepEqual(recipeLanguages(state), ['curl'], `${state.scenarioId} from ${state.scenarioSource}`);
    // Asked for all the same, the TypeScript text is the server's requests as comments.
    const out = renderTsRecipe(state);
    assert.match(out, /^\/\/ This scenario runs on the server that holds it\. Use the curl tab for its requests\.$/m);
    assert.doesNotMatch(out, /^(?!\/\/)/m);
    assert.doesNotMatch(out, /readFile|WorldModel/);
  }
  // A brief, and a brief compiled just now, have both.
  assert.deepEqual(recipeLanguages(baseInput), ['ts', 'curl']);
  const compiledScenario = { id: 'harbour-evacuation', presets: [], setup: { defaultTurns: 6, defaultSeed: 7 } } as unknown as NonNullable<RecipeInput['compiledScenario']>;
  assert.deepEqual(recipeLanguages({ ...baseInput, scenarioId: 'harbour-evacuation', compiledScenario }), ['ts', 'curl']);
});

test('the curl recipe of a scenario names its server, says whose session it needs and posts the real requests', () => {
  const out = renderCurlRecipe(marsBuiltIn).split('\n');
  assert.equal(out[0], "PARACOSM_URL='https://paracosm.agentos.sh'");
  assert.equal(out[1], '# Any session runs this scenario: the first request makes cookies.txt.');
  assert.equal(out[2], 'curl -b cookies.txt -c cookies.txt -H "Content-Type: application/json" -d \'{"id":"mars-genesis"}\' "$PARACOSM_URL/scenario/switch"');
  // The run's body names the scenario twice, as Start's does, and leaves turns and seed to the scenario.
  const body = JSON.parse(/-d '(.*)' "\$PARACOSM_URL\/setup"$/.exec(out[3])![1]);
  assert.deepEqual(body, { scenarioId: 'mars-genesis', quickstart: { scenarioId: 'mars-genesis' }, actors: marsLeaders });
  assert.equal(out.length, 4);

  assert.equal(renderCurlRecipe({ ...marsBuiltIn, scenarioId: 'atlas-lab', scenarioSource: 'disk' }).split('\n')[1],
    '# Any session runs this scenario: the first request makes cookies.txt.');
  assert.equal(renderCurlRecipe({ ...marsBuiltIn, scenarioId: 'my-station', scenarioSource: 'memory' }).split('\n')[1],
    '# Use the cookie jar from the session that stored this scenario.');
  assert.equal(renderCurlRecipe({ ...marsBuiltIn, scenarioId: 'harbour-evacuation', scenarioSource: 'compiled' }).split('\n')[1],
    '# Use the cookie jar from the session that compiled this scenario.');
  // The server lists a compile it keeps for one visitor to that visitor alone, with its brief. So a compiled
  // scenario whose brief this visitor reads may need their session, and one listed with no brief runs for any.
  const compiledEarlier: RecipeInput = { ...marsBuiltIn, scenarioId: 'harbour-evacuation', scenarioSource: 'compiled' };
  assert.equal(renderCurlRecipe({ ...compiledEarlier, briefRead: true }).split('\n')[1],
    '# Use the cookie jar from the session that compiled this scenario.');
  assert.equal(renderCurlRecipe({ ...compiledEarlier, briefRead: false }).split('\n')[1],
    '# Any session runs this scenario: the first request makes cookies.txt.');
  // The brief says nothing of a scenario a visitor stored: it is theirs alone.
  assert.equal(renderCurlRecipe({ ...marsBuiltIn, scenarioId: 'my-station', scenarioSource: 'memory', briefRead: false }).split('\n')[1],
    '# Use the cookie jar from the session that stored this scenario.');
  // With no server named the recipe leaves PARACOSM_URL to its reader, as the one of a brief compiled just now does.
  assert.equal(renderCurlRecipe({ ...baseInput, scenarioId: 'atlas-lab' }).split('\n')[0],
    '# Use the cookie jar from the session that compiled this scenario.');
  // A larger run than the scenario writes leaders for asks the server to write them.
  const larger = renderCurlRecipe({ ...marsBuiltIn, actorCount: 3 });
  assert.match(larger, /-d '\{"scenarioId":"mars-genesis","count":3\}' "\$PARACOSM_URL\/api\/quickstart\/generate-actors" > leaders\.json/);
  assert.doesNotMatch(larger, /Aria Chen/);
});

test('a server address with a quote in it stays one shell word', () => {
  assert.equal(renderCurlRecipe({ ...marsBuiltIn, serverUrl: "http://host'; echo out #" }).split('\n')[0],
    "PARACOSM_URL='http://host'\\''; echo out #'");
});

test('a compiled world with no written leaders keeps that world for three to six leaders', () => {
  const compiledScenario = {
    id: 'harbour-evacuation',
    presets: [],
    setup: { defaultTurns: 6, defaultSeed: 7 },
  } as unknown as NonNullable<RecipeInput['compiledScenario']>;
  for (const actorCount of [3, 6]) {
    const out = renderTsRecipe({ ...baseInput, actorCount, scenarioId: 'harbour-evacuation', compiledScenario });
    assert.match(out, /"id": "harbour-evacuation"/);
    assert.match(out, /WorldModel\.fromScenario\(scenario\)/);
    assert.match(out, new RegExp(`generateQuickstartActors\\(scenario, ${actorCount}\\)`));
    assert.doesNotMatch(out, /runMany/);
  }
});
