import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCueLine,
  hexacoChatUserModel,
  instruments,
  pickCues,
  traitModelRegistry,
  traitZone,
} from '../../../src/engine/conversation-twin/index.js';
import { hexacoModel } from '../../../src/engine/traits/hexaco.js';

const bank = new Map(instruments.ipipHexaco240.items.map((item) => [item.id, item]));
const ZONES = [['low', '-'], ['high', '+']] as const;

/** Words of four letters or more, in lower case. */
function wordsOf(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);
}

describe('hexacoChatUserModel', () => {
  it("has the HEXACO model's six axes in its order", () => {
    assert.deepEqual(
      hexacoChatUserModel.axes.map((axis) => axis.id),
      ['emotionality', 'openness', 'honestyHumility', 'conscientiousness', 'extraversion', 'agreeableness'],
    );
    assert.deepEqual(
      hexacoChatUserModel.axes.map((axis) => axis.id),
      hexacoModel.axes.map((axis) => axis.id),
    );
  });

  it('is in the registry, beside the model of a leader', () => {
    assert.equal(traitModelRegistry.require('hexaco-chat-user'), hexacoChatUserModel);
    assert.equal(traitModelRegistry.require('hexaco'), hexacoModel);
  });

  for (const axis of hexacoChatUserModel.axes) {
    for (const [zone, keyed] of ZONES) {
      it(`${axis.id}, ${zone}: the cue is written from items of that domain at that end of the scale`, () => {
        const cue = hexacoChatUserModel.cues[axis.id]?.[zone] ?? '';
        const sources = hexacoChatUserModel.cueSources[axis.id]?.[zone] ?? [];
        assert.match(cue, /^you /);
        assert.ok(sources.length >= 1, 'lists a source item');
        for (const id of sources) {
          const item = bank.get(id);
          assert.ok(item, `${id} is an item of the bank`);
          assert.deepEqual([item.domain, item.keyed], [axis.id, keyed], id);
          const cueWords = wordsOf(cue);
          assert.ok([...wordsOf(item.text)].some((word) => cueWords.has(word)), `the cue uses no word of "${item.text}"`);
        }
      });
    }
  }

  it('prints no cue for a mid-range profile', () => {
    for (const value of [0.36, 0.5, 0.64]) {
      const traits = Object.fromEntries(hexacoModel.axes.map((axis) => [axis.id, value]));
      const profile = { modelId: 'hexaco-chat-user', traits };
      assert.equal(traitZone(value), 'mid');
      assert.deepEqual(pickCues(profile, hexacoChatUserModel), []);
      assert.equal(buildCueLine(profile, hexacoChatUserModel), '');
    }
  });

  it('gives one line for one profile, byte for byte', () => {
    const profile = {
      modelId: 'hexaco-chat-user',
      traits: { agreeableness: 0.28, emotionality: 0.78, extraversion: 0.48, openness: 0.6 },
    };
    assert.equal(
      buildCueLine(profile, hexacoChatUserModel, { preface: 'How you tend to be' }),
      'How you tend to be: you worry about things, get stressed out easily and look for reassurance and support; ' +
        "you are easily annoyed by others' mistakes, quick to judge and hard to satisfy.",
    );
  });
});
