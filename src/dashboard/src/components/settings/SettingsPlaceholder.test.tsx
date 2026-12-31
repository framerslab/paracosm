/**
 * Settings' placeholder as the build writes it into the page: it draws with
 * no browser and no props, holds the words that wait for nothing, and says
 * nothing of whose key pays for a run.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SettingsPlaceholder } from './SettingsPlaceholder.js';

// The test runner's JSX reads React from the global scope, as the components it draws expect.
(globalThis as { React?: unknown }).React = React;

/** The words a page's text holds: the tags are taken out, and with them the lengths the bars are drawn from. */
const wordsOf = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const headings = (html: string, level: number): string[] => [...html.matchAll(new RegExp(`<h${level}[^>]*>(.*?)</h${level}>`, 'g'))].map(match => match[1]);

test('the settings stand with their headings, a row a provider and the six roles', () => {
  const html = renderToStaticMarkup(<SettingsPlaceholder />);
  assert.deepEqual(headings(html, 2), ['API keys', 'Models and cost', 'Web search', 'Stored data']);
  assert.deepEqual(headings(html, 3), ['OpenAI', 'Anthropic', 'Runs kept in this browser', 'The run on screen']);
  const words = wordsOf(html);
  for (const said of ['Settings', 'Event log', 'Back to Run', 'Departments', 'Leaders', 'Event director', 'Judge', 'Reactions', 'Verdict']) {
    assert.ok(words.includes(said), said);
  }
});

test('no word says whose key pays, or what a free run is held to, before the server has said it', () => {
  const words = wordsOf(renderToStaticMarkup(<SettingsPlaceholder />));
  for (const early of ['Free runs', 'free run', 'our key', 'Runs use', 'our server', 'this server', 'with no key', 'gpt-']) {
    assert.ok(!words.includes(early), early);
  }
});

test('an address that names the event log opens on its columns, not on the settings', () => {
  const html = renderToStaticMarkup(<SettingsPlaceholder view="log" />);
  assert.ok(!html.includes('API keys'));
  assert.ok(wordsOf(html).includes('What happened'));
  assert.match(html, /aria-selected="true"[^>]*>Event log</);
});

test('nothing in it takes the focus: no link with an address, no field and no key', () => {
  for (const html of [renderToStaticMarkup(<SettingsPlaceholder />), renderToStaticMarkup(<SettingsPlaceholder view="log" />)]) {
    assert.doesNotMatch(html, /<(button|input|select|textarea)\b|\bhref=|tabindex="0"/i);
  }
});
