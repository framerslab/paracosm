/**
 * The Chat tab's reading of an answer that arrives as it is written
 * (docs/design/chat-redesign-2026-12-06, FEATURES.md feature 3).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readAnswerStream } from './answerStream.js';

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** A body that delivers the text in the chunks given, as a network does: cut anywhere. */
function bodyOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

test('the words arrive in order and the last event carries the whole answer', async () => {
  const sent = frame('words', { text: 'We ran ' }) + frame('words', { text: 'the full cycle.' }) + frame('answer', { reply: 'We ran the full cycle.', seconds: 2.1 });
  const seen: string[] = [];
  const read = await readAnswerStream(bodyOf([sent]), soFar => seen.push(soFar));
  assert.deepEqual(seen, ['We ran ', 'We ran the full cycle.']);
  assert.equal(read.words, 'We ran the full cycle.');
  assert.deepEqual(read.answer, { reply: 'We ran the full cycle.', seconds: 2.1 });
  assert.equal(read.failed, null);
});

test('an event cut across two reads, and a character cut across two reads, are read whole', async () => {
  const sent = frame('words', { text: 'Perchlorate, “quiet poison”. ' }) + frame('answer', { reply: 'done' });
  const bytes = new TextEncoder().encode(sent);
  // Every way of cutting the bytes in two gives the same reading.
  for (let cut = 1; cut < bytes.length; cut++) {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut));
        controller.enqueue(bytes.slice(cut));
        controller.close();
      },
    });
    const read = await readAnswerStream(body, () => undefined);
    assert.equal(read.words, 'Perchlorate, “quiet poison”. ', `cut at ${cut}`);
    assert.deepEqual(read.answer, { reply: 'done' }, `cut at ${cut}`);
  }
});

test('a stream that fails after its first words says so, and one that just ends carries neither', async () => {
  const failed = await readAnswerStream(bodyOf([frame('words', { text: 'We ran ' }), frame('failed', { error: 'The answer could not be finished.', code: 'failed' })]), () => undefined);
  assert.equal(failed.answer, null);
  assert.deepEqual(failed.failed, { error: 'The answer could not be finished.', code: 'failed' });
  assert.equal(failed.words, 'We ran ');

  const dropped = await readAnswerStream(bodyOf([frame('words', { text: 'We ran ' })]), () => undefined);
  assert.deepEqual({ answer: dropped.answer, failed: dropped.failed, words: dropped.words }, { answer: null, failed: null, words: 'We ran ' });
});

test('a connection that drops after the last event still gives the whole answer, and one that drops before it rejects', async () => {
  const encoder = new TextEncoder();
  /** A body that sends the text given, then fails on the next read, as a connection reset does. */
  const resetAfter = (sent: string) => {
    let pulls = 0;
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls === 1) controller.enqueue(encoder.encode(sent));
        else controller.error(new Error('connection reset'));
      },
    });
  };
  const answered = await readAnswerStream(resetAfter(frame('words', { text: 'Yes.' }) + frame('answer', { reply: 'Yes.', sources: [] })), () => undefined);
  assert.deepEqual(answered.answer, { reply: 'Yes.', sources: [] });
  assert.equal(answered.words, 'Yes.');

  const failed = await readAnswerStream(resetAfter(frame('failed', { error: 'The answer could not be finished.', code: 'failed' })), () => undefined);
  assert.deepEqual(failed.failed, { error: 'The answer could not be finished.', code: 'failed' });

  await assert.rejects(readAnswerStream(resetAfter(frame('words', { text: 'We ran ' })), () => undefined), /connection reset/);
});

test('an event that is not one of the three, or whose data is not an object, is passed over', async () => {
  const sent = 'event: ping\ndata: {}\n\n' + 'event: words\ndata: not json\n\n' + frame('words', { text: 7 }) + frame('words', { text: 'Yes.' }) + frame('answer', { reply: 'Yes.' });
  const read = await readAnswerStream(bodyOf([sent]), () => undefined);
  assert.equal(read.words, 'Yes.');
  assert.deepEqual(read.answer, { reply: 'Yes.' });
});

test('a reply that holds a line or paragraph separator is read whole', async () => {
  const text = 'One line.\u2028Another.\u2029A third.';
  const frames = [
    `event: words\ndata: ${JSON.stringify({ text })}\n\n`,
    `event: answer\ndata: ${JSON.stringify({ reply: text, sources: [] })}\n\n`,
  ];
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(new TextEncoder().encode(frame));
      controller.close();
    },
  });
  const read = await readAnswerStream(body, () => undefined);
  assert.equal(read.words, text);
  assert.equal(read.answer?.reply, text);
});
