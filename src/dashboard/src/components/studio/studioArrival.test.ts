/**
 * How a visit reached Studio's Author tab, as `studio_arrive` names it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resetStudioArrivalForTest, studioArrivalFrom } from './studioArrival.js';

/** A window whose page was reached the way `type` says. */
const pageReachedBy = (type: string) => ({ performance: { getEntriesByType: () => [{ type }] } }) as unknown as Window;

test('the first showing of a page loaded on the tab is an address arrival, or a history one by the back key', () => {
  resetStudioArrivalForTest();
  assert.equal(studioArrivalFrom(true, pageReachedBy('navigate')), 'address');
  resetStudioArrivalForTest();
  assert.equal(studioArrivalFrom(true, pageReachedBy('reload')), 'address');
  resetStudioArrivalForTest();
  assert.equal(studioArrivalFrom(true, pageReachedBy('back_forward')), 'history');
});

test('every later showing in the same page, and a page loaded on another tab, is a press of the tab row', () => {
  resetStudioArrivalForTest();
  assert.equal(studioArrivalFrom(true, pageReachedBy('navigate')), 'address');
  assert.equal(studioArrivalFrom(true, pageReachedBy('navigate')), 'tab');
  resetStudioArrivalForTest();
  assert.equal(studioArrivalFrom(false, pageReachedBy('back_forward')), 'tab');
  resetStudioArrivalForTest();
  assert.equal(studioArrivalFrom(true, {} as Window), 'address', 'a browser with no navigation entry');
});
