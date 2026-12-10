/**
 * The scenario creator's views, their width classes and the address that
 * names one.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CREATOR_VIEWS, REST_VIEW, hrefWithView, viewFromHref } from './creatorView.js';
import { createDashboardTabHref } from '../../../tab-routing.js';

test('each width class has its views and the one it shows at rest', () => {
  assert.deepEqual(CREATOR_VIEWS.wide, ['form', 'both', 'json']);
  assert.deepEqual(CREATOR_VIEWS.mid, ['form', 'json']);
  assert.deepEqual(CREATOR_VIEWS.phone, ['form', 'json', 'preview'], 'below 600 px the preview is the third view');
  assert.deepEqual(REST_VIEW, { phone: 'form', mid: 'form', wide: 'both' });
  for (const width of ['phone', 'mid', 'wide'] as const) assert.ok(CREATOR_VIEWS[width].includes(REST_VIEW[width]));
});

test('the address names a view, keeps every other part, and another tab drops it', () => {
  const studio = 'https://paracosm.agentos.sh/sim?tab=studio';
  assert.equal(viewFromHref(studio), null);
  assert.equal(viewFromHref(`${studio}&view=json`), 'json');
  assert.equal(viewFromHref(`${studio}&view=sideways`), null, 'a view no width has names none');
  assert.equal(hrefWithView(studio, 'json'), `${studio}&view=json`);
  assert.equal(hrefWithView(`${studio}&view=json&sub=author`, 'form'), `${studio}&view=form&sub=author`);
  assert.equal(hrefWithView(`${studio}&view=json`, null), studio);
  assert.equal(createDashboardTabHref(`${studio}&view=json`, 'library'), 'https://paracosm.agentos.sh/sim?tab=library');
  assert.equal(createDashboardTabHref(`${studio}&view=json`, 'studio'), `${studio}&view=json`, 'the tab itself keeps its view');
});
