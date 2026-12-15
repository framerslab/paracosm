import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

/** The stylesheet's rules without its comments, which may name a selector they do not use. */
const rulesOf = (scss: string): string => scss.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

it('asks no :has() of the Watch body: a run of 300 leaders changes the body thousands of times as it plays in, and the replay never ended', () => {
  // `.scrollableBody:has(> .oneLeader) > *` was checked again on each change inside the body: the forged tool view's
  // 300-actor replay no longer reached Complete in 150 s, and the 24-actor one took half as long again.
  const rules = rulesOf(read('./SimView.module.scss'));
  assert.doesNotMatch(rules, /:has\(/, 'SimView.module.scss holds every rule of the Watch body; none of them asks :has()');
});

it('marks the body of a run of one leader from SimView, and its rows keep their height by that mark', () => {
  const view = read('./SimView.tsx');
  const rules = rulesOf(read('./SimView.module.scss'));
  assert.match(view, /className=\{styles\.scrollableBody\} data-watch-body=\{[^}]+\} data-one-leader=\{oneLeader \|\| undefined\}/,
    'the body says it holds a run of one leader');
  assert.match(view, /\{oneLeader && <div className=\{styles\.oneLeader\}>/, 'the one-leader field shows on the same condition');
  assert.match(rules, /\.scrollableBody\[data-one-leader\] > \* \{ flex-shrink: 0; \}/, 'the rows over the field keep their height');
});
