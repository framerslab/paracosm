/** What Studio's Author tab says of a file it reads. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleRefused, kindLine, notAStudioFile } from './fileKind.js';

test('the kind line says what a file is and where it opens', () => {
  assert.equal(kindLine('mars.json', 'scenario'), 'mars.json is a scenario. It opens here to edit.');
  assert.equal(kindLine('run-950.json', 'run_watch'), 'run-950.json is a saved run. Opening it on Watch…');
  assert.equal(kindLine('digital-twin-maria-chen-21events.json', 'twin_watch'), 'digital-twin-maria-chen-21events.json is a digital twin’s saved run. Opening it on Watch…');
  assert.equal(kindLine('pair.json', 'bundle', 12), 'pair.json is a bundle of 12 runs. Opening it in Studio…');
});

test('a file that is none of the three is told what it lacks and what it holds', () => {
  assert.equal(notAStudioFile('notes.json', { title: 'Notes', lines: [] }), 'notes.json is not a scenario, a saved run or a bundle: it holds no id, no events and no runs. It holds title and lines.');
  assert.equal(notAStudioFile('labels.json', { labels: {} }), 'labels.json is not a scenario, a saved run or a bundle: it holds no id, no events and no runs. It holds labels.');
  assert.equal(notAStudioFile('list.json', [1, 2]), 'list.json is not a scenario, a saved run or a bundle: it holds no id, no events and no runs. It holds a list.');
  assert.equal(notAStudioFile('odd.json', { id: 'x', a: 1, b: 2, c: 3 }), 'odd.json is not a scenario, a saved run or a bundle: it holds no events and no runs. It holds id, a and b.');
});

test('a bundle the reader refuses keeps the reader\'s reason', () => {
  assert.equal(bundleRefused('empty.json', 'Bundle is empty'), 'empty.json is a bundle Studio cannot open. Bundle is empty.');
  assert.equal(bundleRefused('odd.json', 'Bundle item 2: metadata: Required.'), 'odd.json is a bundle Studio cannot open. Bundle item 2: metadata: Required.');
});
