import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { READ_DEADLINE_MS } from '../../../within.js';
import { StartList, resetStartSourcesForTest } from './StartList.js';
import { BUILTIN_STARTS } from './builtinStarts.js';

/** Keep the list's own press handlers so the test can choose again while a read is pending. */
function starts(opened: string[], onChoose?: () => void) {
  const presses = new Map<string, () => void>();
  function collect(children: React.ReactNode) {
    React.Children.forEach(children, child => {
      if (!React.isValidElement<{ 'data-start'?: string; onClick?: () => void; children?: React.ReactNode }>(child)) return;
      const key = child.props['data-start'];
      if (key && child.props.onClick) presses.set(key, child.props.onClick);
      else collect(child.props.children);
    });
  }
  function Rows() {
    const list = StartList({ onChoose, onOpen: (file, from) => opened.push(file.copyOf ?? from) });
    collect(list);
    return list;
  }
  renderToStaticMarkup(<Rows />);
  return (key: string) => presses.get(key)!();
}

test('a later start takes the place of a built-in still opening', async t => {
  const [first, second] = BUILTIN_STARTS;
  let finish!: (answer: Response) => void;
  t.mock.method(globalThis, 'fetch', (path: string) => path.includes(first.id)
    ? new Promise<Response>(resolve => { finish = resolve; })
    : Promise.resolve(Response.json({ source: { id: second.id } })));
  for (const next of ['blank', 'template', second.id]) {
    resetStartSourcesForTest();
    const opened: string[] = [];
    let chosen = 0;
    const press = starts(opened, () => { chosen += 1; });
    press(first.id);
    assert.equal(chosen, 1, 'a press is told before its file is in');
    press(next);
    finish(Response.json({ source: { id: first.id } }));
    await setImmediate();
    assert.deepEqual(opened, [next]);
  }
});

test('a stalled body leaves no pending or cached answer for a later visit', async t => {
  resetStartSourcesForTest();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const id = BUILTIN_STARTS[0].id;
  const opened: string[] = [];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ source: { id } }));
  let finish!: (body: unknown) => void;
  const response = Response.json({});
  response.json = () => new Promise(resolve => { finish = resolve; });
  fetch.mock.mockImplementationOnce(async () => response);
  starts(opened)(id);
  await setImmediate();
  t.mock.timers.tick(READ_DEADLINE_MS);
  await setImmediate();
  finish({ source: { id: 'late' } });
  await setImmediate();
  assert.deepEqual(opened, []);
  starts(opened)(id);
  await setImmediate();
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual(opened, [id]);
});
