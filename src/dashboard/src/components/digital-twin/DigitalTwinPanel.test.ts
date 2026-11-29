import test from 'node:test';
import assert from 'node:assert/strict';
import { formatProfileValue } from './DigitalTwinPanel.js';

test('a profile year prints as an ungrouped integer', () => {
  assert.equal(formatProfileValue(2018, 'foundedYear'), '2018');
  assert.equal(formatProfileValue(2018, 'FOUNDEDYEAR'), '2018');
});

test('other profile numbers use grouping and up to two decimal places', () => {
  assert.equal(formatProfileValue(1234.5, 'headcount'), '1,234.5');
  assert.equal(formatProfileValue(1234.567, 'headcount'), '1,234.57');
  assert.equal(formatProfileValue(2018.5, 'foundedYear'), '2,018.5');
});
