import type { ScenarioPackage, ScenarioPreset } from '../../../../engine/types.js';

/**
 * Pure helpers that render the Quickstart form state as a TypeScript SDK
 * recipe and a curl recipe. Used by ViewAsCodePanel; no React, no DOM,
 * no I/O — fully unit-testable.
 *
 * @module paracosm/dashboard/quickstart/view-as-code
 */

/** Subset of Quickstart input state that the recipes mirror. */
export interface RecipeInput {
  seedText: string;
  domainHint?: string;
  sourceUrl?: string;
  /** Number of HEXACO leaders the run will generate. */
  actorCount: number;
  scenarioId?: string;
  compiledScenario?: ScenarioPackage;
  leaders?: ReadonlyArray<{ name: string }>;
  /**
   * Where the server holds the scenario `scenarioId` names, as GET
   * /scenarios says it: `builtin`, `disk`, `compiled` or `memory`. It decides
   * whether a TypeScript recipe exists and whose session the curl recipe
   * needs.
   */
  scenarioSource?: string;
  /**
   * Whether this visitor reads the brief a `compiled` scenario came from, as
   * GET /scenarios answers it. The server lists a compile it keeps for one
   * visitor to that visitor alone, with its brief, so `false` says the
   * scenario is one every session runs.
   */
  briefRead?: boolean;
  /** The server the curl recipe calls, as an origin: the recipe sets PARACOSM_URL to it. */
  serverUrl?: string;
}

/** A language a recipe is written in: a tab of the panel. */
export type RecipeLanguage = 'ts' | 'curl';

/**
 * The built-in scenarios the `paracosm` package exports, by scenario id: the
 * same worlds the server runs under those ids.
 */
const PACKAGE_SCENARIOS: Readonly<Record<string, string>> = {
  'mars-genesis': 'marsScenario',
  'lunar-outpost': 'lunarScenario',
};

/** The world a TypeScript recipe runs: the compiled package in hand, or a built-in the package exports. */
type RecipeWorld = { scenario: ScenarioPackage } | { exported: string };

/**
 * The world of the scenario `scenarioId` names, where code outside the
 * server can hold it. A scenario on the server's disk, one compiled earlier
 * and one a visitor stored have none: the files a visitor can get of them
 * carry no hooks, so they run on the server alone.
 */
function recipeWorld(state: RecipeInput): RecipeWorld | null {
  if (state.compiledScenario) return { scenario: state.compiledScenario };
  const id = state.scenarioId;
  if (state.scenarioSource === 'builtin' && id !== undefined && Object.hasOwn(PACKAGE_SCENARIOS, id)) {
    return { exported: PACKAGE_SCENARIOS[id] };
  }
  return null;
}

/**
 * The languages a recipe for `state` is true in. A brief has both. A
 * scenario on a server always has curl, and TypeScript only where its world
 * can be held outside the server ({@link recipeWorld}).
 */
export function recipeLanguages(state: RecipeInput): RecipeLanguage[] {
  return !state.scenarioId || recipeWorld(state) ? ['ts', 'curl'] : ['curl'];
}

/** The leaders the recipe runs: the ones it was given, else the compiled scenario's own. */
function scenarioLeaders(state: RecipeInput): ReadonlyArray<{ name: string }> {
  const preset: (ScenarioPreset & { actors?: ScenarioPreset['leaders'] }) | undefined = state.compiledScenario?.presets[0];
  return state.leaders ?? preset?.leaders ?? preset?.actors ?? [];
}

/** The curl recipe as TypeScript comments, under a line that says why. */
function serverRequests(why: string, state: RecipeInput): string {
  return why + '\n' + renderCurlRecipe(state).split('\n').map(line => '// ' + line).join('\n');
}

/**
 * Render the form state as a TypeScript recipe. Use runMany for up to
 * six leaders and compile, generate and batch explicitly for larger runs.
 * A scenario on a server runs its own world: the compiled package, or the
 * built-in the package exports.
 */
export function renderTsRecipe(state: RecipeInput): string {
  if (state.scenarioId) {
    const world = recipeWorld(state);
    if (!world) return serverRequests('// This scenario runs on the server that holds it. Use the curl tab for its requests.', state);
    if (state.actorCount > 6) return serverRequests('// Use the curl tab for the server requests for this cohort.', state);
    const leaders = scenarioLeaders(state);
    const selected = leaders.slice(0, state.actorCount);
    // The reviewed world stays the run's world at every size up to six;
    // leaders it does not write are generated for it.
    const writes = selected.length >= state.actorCount;
    const names = [
      'WorldModel',
      ...(writes ? [] : ['generateQuickstartActors']),
      'scenario' in world ? 'type ScenarioPackage' : `${world.exported} as scenario`,
    ];
    return [
      `import { ${names.join(', ')} } from 'paracosm';`,
      '',
      ...('scenario' in world ? ['const scenario = ' + JSON.stringify(world.scenario, null, 2) + ' as ScenarioPackage;'] : []),
      'const wm = WorldModel.fromScenario(scenario);',
      writes
        ? `const actors = ${JSON.stringify(selected, null, 2)};`
        : `const actors = await generateQuickstartActors(scenario, ${state.actorCount});`,
      'const { results } = await wm.batch({',
      '  actors,',
      '  turns: scenario.setup.defaultTurns,',
      '  seed: scenario.setup.defaultSeed ?? 42,',
      '});',
      'results.forEach(({ leader, fingerprint }) => console.log(leader, fingerprint));',
    ].join('\n');
  }
  const seed = escapeForTsTemplate(state.seedText.length > 0 ? state.seedText : '<paste your scenario above>');
  if (state.actorCount > 6) {
    const input = state.sourceUrl
      ? `{ seedText: '', sourceUrl: new URL('${escapeForTsSingleQuote(state.sourceUrl)}').toString() }`
      : `{ seedText: \`${seed}\` }`;
    return [
      '// Recreate this Quickstart run from your code.',
      '// runMany takes 2 to 6 leaders.',
      "import { WorldModel, generateQuickstartActors } from 'paracosm';",
      '',
      `const wm = await WorldModel.fromPrompt(${input});`,
      `const actors = await generateQuickstartActors(wm.scenario, ${state.actorCount});`,
      'const { results } = await wm.batch({',
      '  actors,',
      '  turns: wm.scenario.setup.defaultTurns,',
      '  seed: wm.scenario.setup.defaultSeed ?? 42,',
      '  // Leaders that run at once; batch runs one at a time without it.',
      '  maxConcurrency: 8,',
      '});',
      '',
      'results.forEach(({ leader, fingerprint }) => console.log(leader, fingerprint));',
    ].join('\n');
  }

  const lines: string[] = [];
  lines.push("// Recreate this Quickstart run from your code.");
  lines.push("import { runMany } from 'paracosm';");
  lines.push('');
  if (state.sourceUrl && state.sourceUrl.length > 0) {
    lines.push('const { runs } = await runMany(');
    lines.push(`  new URL('${escapeForTsSingleQuote(state.sourceUrl)}'),`);
    lines.push(`  { count: ${state.actorCount} },`);
    lines.push(');');
  } else {
    lines.push('const { runs } = await runMany(');
    lines.push(`  \`${seed}\`,`);
    lines.push(`  { count: ${state.actorCount} },`);
    lines.push(');');
  }
  lines.push('');
  lines.push('runs.forEach(({ actor, artifact }) => console.log(actor.name, artifact.fingerprint));');
  return lines.join('\n');
}

/**
 * Escape arbitrary user text for embedding inside a TypeScript template
 * literal (backtick-delimited). Order matters: backslash MUST be replaced
 * first so subsequent replacements do not double-escape it. Newlines pass
 * through verbatim — template literals support them natively.
 */
function escapeForTsTemplate(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');
}

/**
 * Escape user text for embedding inside a single-quoted TypeScript string.
 * Backslash first (same reason as `escapeForTsTemplate`), then literal
 * single quote.
 */
function escapeForTsSingleQuote(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Render the form state as a curl recipe.
 *
 * A scenario on a server (`scenarioId`) gets the requests that run it
 * there: `POST /scenario/switch` picks it, then `POST /setup` starts the run
 * with the leaders the recipe was given, each request with one cookie jar.
 * A run of more leaders than it was given first asks
 * `POST /api/quickstart/generate-actors` to write them. The body leaves
 * turns and seed to the scenario unless the compiled package is in hand.
 * With `serverUrl` the recipe sets PARACOSM_URL itself, and its first
 * comment says whose session reads the scenario (`scenarioSource`, and
 * `briefRead` for a compiled one).
 *
 * A brief with no scenario gets one request to the dashboard's
 * `compile-from-seed` HTTP endpoint. That recipe stops at compile because
 * the endpoint writes no leaders; its comment points to the TypeScript tab
 * for the whole run.
 */
export function renderCurlRecipe(state: RecipeInput): string {
  if (state.scenarioId) {
    const id = state.scenarioId;
    const shell = (text: string) => "'" + text.replace(/'/g, "'\\''") + "'";
    const quote = (value: unknown) => shell(JSON.stringify(value));
    const scenario = state.compiledScenario;
    const leaders = scenarioLeaders(state).slice(0, state.actorCount);
    const setup = {
      scenarioId: id,
      ...(scenario ? { turns: scenario.setup.defaultTurns, seed: scenario.setup.defaultSeed ?? 42 } : {}),
      quickstart: { scenarioId: id },
    };
    // Every visitor reads a built-in and a scenario on the server's disk,
    // and so a compiled scenario the server lists with no brief to read: a
    // compile it keeps for one visitor is listed to that visitor alone, with
    // its brief. Any other compiled scenario, and one a visitor stored, is
    // read with that visitor's cookies.
    const everySession = state.scenarioSource === 'builtin' || state.scenarioSource === 'disk'
      || (state.scenarioSource === 'compiled' && state.briefRead === false && !scenario);
    const session = everySession
      ? '# Any session runs this scenario: the first request makes cookies.txt.'
      : state.scenarioSource === 'memory'
        ? '# Use the cookie jar from the session that stored this scenario.'
        : '# Use the cookie jar from the session that compiled this scenario.';
    return [
      ...(state.serverUrl ? [`PARACOSM_URL=${shell(state.serverUrl)}`] : []),
      session,
      'curl -b cookies.txt -c cookies.txt -H "Content-Type: application/json" ' +
        `-d ${quote({ id })} "$PARACOSM_URL/scenario/switch"`,
      ...(leaders.length === state.actorCount ? [
        'curl -b cookies.txt -H "Content-Type: application/json" ' +
          `-d ${quote({ ...setup, actors: leaders })} "$PARACOSM_URL/setup"`,
      ] : [
        'curl -b cookies.txt -H "Content-Type: application/json" ' +
          `-d ${quote({ scenarioId: id, count: state.actorCount })} "$PARACOSM_URL/api/quickstart/generate-actors" > leaders.json`,
        `jq --argjson setup ${quote(setup)} '$setup + {actors}' leaders.json |`,
        '  curl -b cookies.txt -H "Content-Type: application/json" -d @- "$PARACOSM_URL/setup"',
      ]),
    ].join('\n');
  }
  const body: Record<string, string | number> = {
    seedText: state.seedText.length > 0 ? state.seedText : '<paste your scenario above>',
  };
  if (state.domainHint && state.domainHint.trim().length > 0) {
    body.domainHint = state.domainHint;
  }
  // Only emit actorCount in the curl body when the user moved off the
  // dashboard default. 2 is the slider's starting point; 3+ runs are
  // first-class on every surface, so the field is optional.
  if (state.actorCount !== 2) {
    body.actorCount = state.actorCount;
  }
  // sourceUrl is intentionally omitted from the curl body — the
  // compile-from-seed endpoint accepts it via a different field name
  // (`seedUrl`); rather than translate, the curl recipe scopes itself
  // to the seedText path and points users at the TS variant for the
  // URL-fetch flow.
  const json = JSON.stringify(body);
  // Wrap the JSON body in single quotes for the shell. The only edge
  // case is a literal `'` inside the JSON — handled by the standard
  // sh-quote idiom: replace every `'` with `'\''`.
  const shellQuoted = `'${json.replace(/'/g, "'\\''")}'`;

  const lines: string[] = [];
  lines.push('# This compiles a typed ScenarioPackage from your prompt.');
  lines.push('# For the full flow (auto-generate HEXACO leaders + simulate),');
  lines.push('# install paracosm and use the TypeScript tab.');
  lines.push('curl -X POST https://paracosm.agentos.sh/api/quickstart/compile-from-seed \\');
  lines.push("  -H 'Content-Type: application/json' \\");
  lines.push(`  -d ${shellQuoted}`);
  return lines.join('\n');
}
