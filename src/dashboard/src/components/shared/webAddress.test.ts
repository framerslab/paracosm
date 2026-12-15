import { it } from 'node:test';
import assert from 'node:assert/strict';
import { webAddress } from './webAddress';

it('keeps an absolute http or https address, trimmed, and nothing else', () => {
  assert.equal(webAddress(' https://doi.org/10.1126/science.1172339 '), 'https://doi.org/10.1126/science.1172339');
  assert.equal(webAddress('http://example.org/a'), 'http://example.org/a');
  for (const other of ['javascript:alert(1)', 'data:text/html,<p>', 'ftp://example.org', '/sim?tab=reports', 'NASA ECLSS overview', '', null, undefined, 42]) {
    assert.equal(webAddress(other), '', String(other));
  }
});
