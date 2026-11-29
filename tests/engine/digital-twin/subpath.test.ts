/**
 * Tests for the paracosm/digital-twin subpath barrel. The subpath
 * re-exports WorldModel as DigitalTwin (no wrapper class) and the
 * digital-twin-relevant types (SubjectConfig, InterventionConfig,
 * RunArtifact). The class identity check is the core invariant: any
 * future refactor that wraps WorldModel must update this test
 * deliberately.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as DigitalTwinModule from '../../../src/engine/digital-twin/index.js';
import { SubjectConfigSchema, InterventionConfigSchema } from '../../../src/engine/schema/index.js';
import { WorldModel } from '../../../src/runtime/world-model/index.js';

test('paracosm/digital-twin re-exports DigitalTwin as the same class as WorldModel', () => {
  assert.equal(DigitalTwinModule.DigitalTwin, WorldModel, 'DigitalTwin must be the same class as WorldModel');
});

test('paracosm/digital-twin types hold the shapes their schemas accept', () => {
  // The run strips types without checking them, so each object is also
  // parsed by its schema: a field the schema does not have fails here.
  const subj: import('../../../src/engine/schema/index.js').SubjectConfig = { id: 's', name: 'Dana', profile: { age: 31 } };
  const iv: import('../../../src/engine/schema/index.js').InterventionConfig = { id: 'i', name: 'Three-step setup', description: 'x', category: 'product change' };
  assert.deepEqual(SubjectConfigSchema.strict().parse(subj), subj);
  assert.deepEqual(InterventionConfigSchema.strict().parse(iv), iv);
});

test('paracosm/digital-twin module exports the expected public names', () => {
  const exportedNames = Object.keys(DigitalTwinModule).sort();
  assert.ok(exportedNames.includes('DigitalTwin'), 'must export DigitalTwin');
});
