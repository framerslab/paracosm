/**
 * A despair death names what drove it (#239).
 *
 * The despair chance reads the lower of a person's psych and the colony's
 * morale, so a person with a healthy psych score can die of despair in a
 * colony whose morale is low. The death's description then names the
 * colony's morale; where psych is the lower, it names the person's decline.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { despairDeathDescription } from '../../src/engine/core/progression.js';

test('a despair death in a low-morale colony names the colony\'s morale, and one from low psych names the person\'s decline', () => {
  assert.equal(
    despairDeathDescription(41, 0.95, 0.3),
    'died at age 41 of despair in a colony at morale 0.30 (psych 0.95)',
  );
  assert.equal(
    despairDeathDescription(41, 0.1, 0.9),
    'died at age 41 of prolonged psychological decline (psych 0.10)',
  );
  assert.equal(
    despairDeathDescription(41, 0.2, 0.2),
    'died at age 41 of prolonged psychological decline (psych 0.20)',
    'psych as low as morale',
  );
  assert.equal(
    despairDeathDescription(41, 0.6, undefined),
    'died at age 41 of prolonged psychological decline (psych 0.60)',
    'a run with no morale',
  );
});
