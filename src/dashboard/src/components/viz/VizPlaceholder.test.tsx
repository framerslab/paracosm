/** Visualization's two pure parts: the sentence with no run, and the boxes of a run on its way. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VizEmpty, VizPlaceholder } from './VizPlaceholder.js';

(globalThis as { React?: unknown }).React = React;

const wordsOf = (html: string): string => html.split(/<[^>]*>/).join('').replace(/\s+/g, ' ').trim();

test('with no run the tab says one sentence, in the scenario’s own word for its place', () => {
  const html = renderToStaticMarkup(<VizEmpty place="company" />);
  assert.equal(wordsOf(html), 'Run a simulation to see the company visualization.');
  assert.ok(!html.includes('data-placeholder'));
});

test('a page that has no scenario yet names no place, and keeps the room of its word', () => {
  const html = renderToStaticMarkup(<VizEmpty />);
  assert.equal(wordsOf(html), 'Run a simulation to see the visualization.');
  assert.match(html, /see the <span[^>]*data-shape=""[^>]*><\/span> visualization\./);
});

test('a run on its way holds two fields, the timeline and the views by name', () => {
  const html = renderToStaticMarkup(<VizPlaceholder />);
  for (const box of ['viz-toolbar', 'viz-field-1', 'viz-field-2', 'viz-timeline']) assert.ok(html.includes(`data-placeholder-box="${box}"`), box);
  for (const view of ['Living', 'Mood', 'Forge', 'Ecology', 'Divergence']) assert.ok(html.includes(`>${view}<`), view);
  assert.ok(!html.includes('Run a simulation'));
});
