/**
 * The address marks of a saved run played in place of a run
 * (insteadAddress.ts): every exit and every other replay drops them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { forgetInstead, INSTEAD_PARAMS } from './insteadAddress';
import { readInstead, savedRunHref } from './onePress';

const ORIGIN = 'https://paracosm.agentos.sh';

test('forgetInstead drops every mark savedRunHref writes and nothing else', () => {
  const url = new URL(savedRunHref(ORIGIN, 'm', { asked: 'lunar-outpost', whatIf: true }));
  url.searchParams.set('focus', 'api-key');
  assert.ok(readInstead(url.href));
  const left = forgetInstead(url);
  assert.equal(left, url, 'the same address, changed in place');
  assert.equal(readInstead(url.href), null);
  for (const name of INSTEAD_PARAMS) assert.equal(url.searchParams.has(name), false, `${name} is dropped`);
  assert.equal(url.searchParams.get('replay'), 'm');
  assert.equal(url.searchParams.get('tab'), 'sim');
  assert.equal(url.searchParams.get('focus'), 'api-key');
});
