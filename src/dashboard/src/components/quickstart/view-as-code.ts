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
}

/**
 * Render the form state as a TypeScript recipe. Use runMany for up to
 * six leaders and compile, generate and batch explicitly for larger runs.
 */
function scenarioLeaders(state: RecipeInput): ReadonlyArray<{ name: string }> {
  const preset: (ScenarioPreset & { actors?: ScenarioPreset['leaders'] }) | undefined = state.compiledScenario?.presets[0];
  return state.leaders ?? preset?.leaders ?? preset?.actors ?? [];
}

export function renderTsRecipe(state: RecipeInput): string {
  if (state.scenarioId && state.actorCount <= 6) {
    const scenario = state.compiledScenario;
    const leaders = scenarioLeaders(state);
    const selected = leaders.slice(0, state.actorCount);
    // The reviewed world stays the run's world at every size up to six;
    // leaders it does not write are generated for it.
    const imports = selected.length >= state.actorCount ? 'WorldModel' : 'WorldModel, generateQuickstartActors';
    const world = scenario
      ? 'const scenario = ' + JSON.stringify(scenario, null, 2) + ' as ScenarioPackage;'
      : `const scenario: ScenarioPackage = JSON.parse(await readFile('${escapeForTsSingleQuote(state.scenarioId)}.json', 'utf8'));`;
    return [
      ...(scenario ? [] : ["import { readFile } from 'node:fs/promises';"]),
      `import { ${imports}, type ScenarioPackage } from 'paracosm';`,
      '',
      world,
      'const wm = WorldModel.fromScenario(scenario);',
      selected.length >= state.actorCount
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
  if (state.scenarioId && state.actorCount > 6) {
    return '// Use the curl tab for the server requests for this cohort.\n' + renderCurlRecipe(state).split('\n').map(line => '// ' + line).join('\n');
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
 * Render the form state as a curl recipe targeting the dashboard's
 * `compile-from-seed` HTTP endpoint. The curl recipe stops at compile
 * because the HTTP surface does not auto-generate HEXACO leaders; the
 * inline comment points users at the TypeScript variant for the full
 * flow.
 */
export function renderCurlRecipe(state: RecipeInput): string {
  if (state.scenarioId) {
    const id = state.scenarioId;
    const quote = (value: unknown) => "'" + JSON.stringify(value).replace(/'/g, "'\\''") + "'";
    const scenario = state.compiledScenario;
    const leaders = scenarioLeaders(state).slice(0, state.actorCount);
    const setup = {
      scenarioId: id,
      ...(scenario ? { turns: scenario.setup.defaultTurns, seed: scenario.setup.defaultSeed ?? 42 } : {}),
      quickstart: { scenarioId: id },
    };
    return [
      '# Use the cookie jar from the session that compiled this scenario.',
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
