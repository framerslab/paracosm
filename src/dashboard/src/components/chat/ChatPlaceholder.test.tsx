/**
 * Chat's placeholder as the build writes it into the page: the three columns
 * with their headings, and no name, figure or question of a run. The bars
 * are as long as the example run's own words, so its turns are checked
 * against the record the build ships.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatPlaceholder, PeopleWaiting, PLACEHOLDER_TURNS } from './ChatPlaceholder.js';
import { turnTag } from './chatRun.js';

(globalThis as { React?: unknown }).React = React;

const wordsOf = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('the three columns stand with their headings and the notice, as the page of the tab', () => {
  const html = renderToStaticMarkup(<ChatPlaceholder />);
  const words = wordsOf(html);
  for (const said of ['Talk with the people of this run', 'Who do you want to ask?', 'What happened in this run', 'You are talking with simulated people.']) {
    assert.ok(words.includes(said), said);
  }
  assert.match(html, /data-chat-place="page"/);
  for (const box of ['chat-colonies', 'chat-map', 'chat-people', 'chat-starters', 'chat-turns']) assert.ok(html.includes(`data-placeholder-box="${box}"`), box);
});

test('opened on a person, it holds the place of their conversation, which a phone shows alone, and nobody to start with', () => {
  const html = renderToStaticMarkup(<ChatPlaceholder view="conversation" />);
  assert.match(html, /data-view="conversation"/);
  for (const box of ['chat-people', 'chat-person']) assert.ok(html.includes(`data-placeholder-box="${box}"`), box);
  assert.ok(!wordsOf(html).includes('Who do you want to ask?'));
  // A phone shows this place alone: the keys of its head are its first words.
  assert.match(wordsOf(html.slice(html.indexOf('data-placeholder-box="chat-person"'))), /People More/);
  assert.match(renderToStaticMarkup(<ChatPlaceholder />), /data-view="people"/);
});

test('no word of a run, and no count of free messages, is said before it is read', () => {
  const words = wordsOf(renderToStaticMarkup(<ChatPlaceholder />));
  for (const early of ['Aria Chen', 'Mars Genesis', 'free messages', 'example run', 'Landfall', 'alive']) assert.ok(!words.includes(early), early);
});

test('a run of the visitor’s keeps no room for the sentence on the example run', () => {
  const exampleOnly = 'This is the example run';
  assert.ok(renderToStaticMarkup(<PeopleWaiting />).includes(exampleOnly));
  assert.ok(!renderToStaticMarkup(<PeopleWaiting example={false} />).includes(exampleOnly));
});

test('the turns’ bars are the example run’s own turns, so its titles take the lines the bars took', () => {
  const record = JSON.parse(readFileSync(new URL('../../landing/chat-example-run.json', import.meta.url), 'utf-8')) as {
    leaders: Array<{ name: string }>;
    events: Array<{ type: string; leader: string; data: { turn: number; time: number; title: string } }>;
  };
  const turns = record.events
    .filter(event => event.type === 'turn_start' && event.leader === record.leaders[0].name)
    .map(({ data }) => ({ tag: turnTag(data), title: data.title }));
  assert.deepEqual(PLACEHOLDER_TURNS.map(turn => ({ ...turn })), turns);
});
