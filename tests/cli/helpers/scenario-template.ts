/**
 * The template beside the scenario source schema
 * (src/engine/schema/template.json): the one scenario file the schema test,
 * the store and compile tests and Studio's Template row share. It passes
 * the scenario source schema, so a test that only needs a scenario the
 * server takes sends it under an id of its own.
 */
import { readFileSync } from 'node:fs';

/** A fresh copy of the template under `id`, safe to change. */
export function templateScenario(id = 'my-scenario'): Record<string, any> {
  const source = JSON.parse(readFileSync(new URL('../../../src/engine/schema/template.json', import.meta.url), 'utf-8')) as Record<string, any>;
  return { ...source, id };
}
