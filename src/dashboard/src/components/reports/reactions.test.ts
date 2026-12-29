import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ProcessedEvent } from '../../hooks/useGameState';
import { playWords } from './playWords';
import { readReactions } from './reactions';

const event = (type: string, turn: number | undefined, data: Record<string, unknown>): ProcessedEvent => ({ id: `${type}-${turn}`, type, turn, time: undefined, data });

test('what people said is read by turn, each with a quote; a reaction with none is left out', () => {
  const said = readReactions([
    event('agent_reactions', 1, { reactions: [
      { agentId: 'a', name: 'Amara Osei', role: 'Senior Specialist', department: 'life-support', mood: 'ANXIOUS', quote: ' The water smells. ' },
      { agentId: 'b', name: 'Bo Lind', quote: '' }, null,
    ] }),
    event('outcome', 1, { reactions: [{ name: 'No one', quote: 'No.' }] }),
    event('agent_reactions', 2, { reactions: [{ quote: 'Who said this?' }] }),
  ]);
  assert.deepEqual([...said], [
    [1, [{ agentId: 'a', name: 'Amara Osei', role: 'Senior Specialist in Life Support', mood: 'anxious', quote: 'The water smells.' }]],
    [2, [{ agentId: undefined, name: 'Someone', role: '', mood: '', quote: 'Who said this?' }]],
  ]);
});

test('the play key says how long the run plays, at the speed chosen', () => {
  assert.deepEqual([playWords(6, 1), playWords(6, 2), playWords(6, 0.5), playWords(1, 4), playWords(30, 1)],
    ['Play the run, 36 seconds', 'Play the run, 18 seconds', 'Play the run, 72 seconds', 'Play the run, 2 seconds', 'Play the run, 3 minutes']);
});
