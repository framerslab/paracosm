/**
 * POST /scenario/store and POST /compile check the scenario with the
 * scenario source schema (src/engine/schema/scenario-source.ts), the check
 * Studio's creator runs in the page.
 *
 * The store kept any JSON with an id, and a compile prepared any object,
 * filling what it left out; neither named a field. Now a scenario that
 * breaks the schema is answered 422 with every problem's path in the file
 * and its rule in words, and nothing is kept, compiled or counted. The
 * template beside the schema is stored and compiled, and the package the
 * compile makes from it passes the prepared check
 * (isRunnableScenarioPackage).
 *
 * Every test goes through createMarsServer over HTTP. The compile runs the
 * real compiler on a stand-in model that answers each hook with text that
 * is no hook, so each hook takes the compiler's own fallback and no model
 * or network is called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { withVisitors } from './helpers/run-server.js';
import { compileScenario } from '../../src/engine/compiler/index.js';
import { isRunnableScenarioPackage } from '../../src/cli/custom-scenarios.js';
import type { GenerateTextFn } from '../../src/engine/compiler/types.js';
import type { ScenarioPackage } from '../../src/engine/types.js';

type Json = Record<string, any>;

/** A fresh copy of the template beside the scenario schema. */
function template(id = 'my-scenario'): Json {
  const source = JSON.parse(readFileSync(new URL('../../src/engine/schema/template.json', import.meta.url), 'utf-8')) as Json;
  return { ...source, id };
}

const noHooks: GenerateTextFn = async () => 'not a hook';

interface Refusal { error: string; problems: Array<{ path: string; message: string }> }

test('a store of a scenario that breaks the schema is answered 422 with each problem, and nothing is kept', async () => {
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const broken = template('turns-too-many');
    broken.setup.defaultTurns = 101;
    delete broken.departments[1].id;

    const res = await v.post('/scenario/store', { scenario: broken, saveToDisk: false });
    assert.equal(res.status, 422);
    const body = await res.json() as Refusal;
    assert.match(body.error, /scenario schema: 2 problems/);
    assert.deepEqual(
      [...body.problems].sort((a, b) => a.path.localeCompare(b.path)),
      [
        { path: 'departments.1.id', message: 'the department has no id' },
        { path: 'setup.defaultTurns', message: 'at most 100' },
      ],
    );
    const held = (await v.json<{ memoryScenarios: string[] }>('/admin-config')).memoryScenarios;
    assert.equal(held.includes('turns-too-many'), false, 'the refused scenario is not held');

    const stored = await v.post('/scenario/store', { scenario: template('my-template-copy'), saveToDisk: false });
    assert.equal(stored.status, 200, 'the template is stored');
    assert.ok((await v.json<{ memoryScenarios: string[] }>('/admin-config')).memoryScenarios.includes('my-template-copy'));
  });
});

test('a compile of a scenario that breaks the schema is answered 422 before it compiles, and the template compiles into a prepared package', async () => {
  const prepared: ScenarioPackage[] = [];
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const broken = template('broken-compile');
    broken.setup.defaultPopulation = 2001;
    const refused = await v.post('/compile', { scenario: broken, webSearch: false });
    assert.equal(refused.status, 422);
    assert.deepEqual((await refused.json() as Refusal).problems, [{ path: 'setup.defaultPopulation', message: 'a whole number from 1 to 2,000' }]);
    assert.equal(prepared.length, 0, 'nothing was compiled');

    const compiled = await v.post('/compile', { scenario: template('template-compile'), webSearch: false });
    assert.equal(compiled.status, 200);
    assert.match(await compiled.text(), /event: complete/);
    assert.equal(prepared.length, 1);
    assert.equal(prepared[0].id, 'template-compile');
    assert.equal(isRunnableScenarioPackage(prepared[0]), true, 'the package compiled from the template passes the prepared check');

    // A file may leave out a part the schema does not ask for; the server
    // gives each its default before the compile, so the package passes too.
    const short = template('short-compile');
    delete short.theme.accentColor;
    delete short.policies.sandbox;
    delete short.world.capacities;
    delete short.setup.configurableSections;
    const filled = await v.post('/compile', { scenario: short, webSearch: false });
    assert.equal(filled.status, 200);
    assert.match(await filled.text(), /event: complete/);
    assert.equal(prepared.length, 2);
    assert.equal(prepared[1].id, 'short-compile');
    assert.equal(isRunnableScenarioPackage(prepared[1]), true, 'the package compiled from a file that left parts out passes the prepared check');
    assert.equal(prepared[1].theme.primaryColor, short.theme.primaryColor, 'a colour the file gives is kept');
  }, {
    compileScenario: async (json, options) => {
      const pkg = await compileScenario(json, { ...options, cache: false, generateText: noHooks });
      prepared.push(pkg);
      return pkg;
    },
  });
});
