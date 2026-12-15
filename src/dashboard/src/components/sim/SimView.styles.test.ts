import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

/** The stylesheet's rules without its comments, which may name a selector they do not use. */
const rulesOf = (scss: string): string => scss.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

/** Every block's selector, written out whole: a nested block's `&` stands for its parent's, as Sass reads it. */
function selectorsOf(scss: string): string[] {
  const rules = rulesOf(scss);
  const open: string[] = [];
  const all: string[] = [];
  let from = 0;
  for (let i = 0; i < rules.length; i++) {
    if (rules[i] === '{') {
      const own = rules.slice(from, i).trim();
      const parent = open.at(-1);
      const whole = parent === undefined ? own : own.includes('&') ? own.replaceAll('&', parent) : `${parent} ${own}`;
      open.push(whole);
      all.push(whole);
      from = i + 1;
    } else if (rules[i] === '}') {
      open.pop();
      from = i + 1;
    } else if (rules[i] === ';') {
      from = i + 1;
    }
  }
  return all;
}

it('asks no :has() of the Watch body: a run of 300 leaders changes the body thousands of times as it plays in, and the replay never ended', () => {
  // `.scrollableBody:has(> .oneLeader) > *` was checked again on each change inside the body: the forged tool view's
  // 300-actor replay no longer reached Complete in 150 s, and the 24-actor one took half as long again.
  const body = selectorsOf(read('./SimView.module.scss')).filter(selector => selector.includes('.scrollableBody'));
  assert.ok(body.length > 0, 'SimView.module.scss styles the Watch body');
  assert.deepEqual(body.filter(selector => selector.includes(':has(')), [], 'no rule of the Watch body asks :has()');
});

it('reads nested rules as Sass does, so a :has() written inside the body block is found too', () => {
  const nested = selectorsOf('.scrollableBody {\n  gap: 1px;\n  &:has(> .x) > * { flex-shrink: 0; }\n  .row { color: red; }\n}\n');
  assert.deepEqual(nested, ['.scrollableBody', '.scrollableBody:has(> .x) > *', '.scrollableBody .row']);
});

it('marks the body of a run of one leader from SimView, and its rows keep their height by that mark', () => {
  const view = read('./SimView.tsx');
  const rules = rulesOf(read('./SimView.module.scss'));
  assert.match(view, /className=\{styles\.scrollableBody\} data-watch-body=\{[^}]+\} data-one-leader=\{oneLeader \|\| undefined\}/,
    'the body says it holds a run of one leader');
  assert.match(view, /\{oneLeader && <div className=\{styles\.oneLeader\}>/, 'the one-leader field shows on the same condition');
  assert.match(rules, /\.scrollableBody\[data-one-leader\] > \* \{ flex-shrink: 0; \}/, 'the rows over the field keep their height');
});
