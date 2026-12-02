import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DOCS_HOME_DESCRIPTION,
  DOCS_HOME_TITLE,
  rewriteDocsHomeHead,
} from '../../scripts/docs-home-head.mjs';

// The head TypeDoc 0.28 writes for the project's home pages (layouts/default.tsx).
const TYPEDOC_HEAD =
  '<!DOCTYPE html><html class="default" lang="en"><head><meta charset="utf-8"/><meta http-equiv="x-ua-compatible" content="IE=edge"/>' +
  '<title>paracosm - v0.9.1220</title><meta name="description" content="Documentation for paracosm"/>' +
  '<meta name="viewport" content="width=device-width, initial-scale=1"/></head><body></body></html>';

test('the docs home says it is the reference for the open-source digital twin API', () => {
  const html = rewriteDocsHomeHead(TYPEDOC_HEAD);
  assert.equal(DOCS_HOME_TITLE, 'Paracosm API reference: digital twin and what-if simulation SDK');
  assert.equal(html.match(/<title>([^<]*)<\/title>/)?.[1], DOCS_HOME_TITLE);
  assert.equal(html.match(/<meta name="description" content="([^"]*)"/)?.[1], DOCS_HOME_DESCRIPTION);
  assert.match(DOCS_HOME_DESCRIPTION, /open-source digital twin API/);
  assert.doesNotMatch(html, /Documentation for paracosm|paracosm - v/);
});

test('a page without the head TypeDoc writes stops the docs build', () => {
  assert.throws(() => rewriteDocsHomeHead('<html><head></head></html>', 'docs/api/modules.html'), /modules\.html: no <title>/);
  assert.throws(() => rewriteDocsHomeHead('<title>x</title>', 'docs/api/index.html'), /index\.html: no description/);
});
