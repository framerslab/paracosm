import test from 'node:test';
import assert from 'node:assert/strict';
import { replyEffort } from '../../../src/engine/provider/reply-effort.js';
import { generateValidatedObject } from '../../../src/llm/generateValidatedObject.js';
import { DEFAULT_MODELS, DEMO_MODELS } from '../../../src/cli/sim-config.js';
import { resolveEconomicsProfile } from '../../../src/runtime/economics/economics-profile.js';
import { z } from 'zod';

test('a GPT-6 call at OpenAI names a low effort, and no other call does', () => {
  for (const model of ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra']) {
    assert.deepEqual(replyEffort('openai', model), { effort: 'low' }, model);
  }
  assert.deepEqual(replyEffort('openai', 'gpt-5.4'), {});
  assert.deepEqual(replyEffort('openai', 'gpt-60'), {});
  assert.deepEqual(replyEffort('openai', undefined), {});
  assert.deepEqual(replyEffort('anthropic', 'claude-haiku-5-5'), {});
  // A GPT-6 name behind another provider is that provider's to set.
  assert.deepEqual(replyEffort('openrouter', 'gpt-6-luna'), {});
});

test('a structured call sends that effort, unless its caller names another', async () => {
  const sent: Array<string | undefined> = [];
  const call = (model: string, effort?: string) => generateValidatedObject({
    provider: 'openai', model, schema: z.object({ ok: z.boolean() }), prompt: 'Answer.', ...(effort ? { effort } : {}),
    _generateObjectImpl: (async (options: { effort?: string }) => {
      sent.push(options.effort);
      return { object: { ok: true }, text: '{"ok":true}', usage: {} };
    }) as never,
  });
  await call('gpt-6-luna');
  await call('gpt-6.2-sol', 'medium');
  await call('gpt-5.4');
  assert.deepEqual(sent, ['low', 'medium', undefined]);
});

test('the economy profile and the demo models name the same OpenAI models', () => {
  const economy = resolveEconomicsProfile({ profileId: 'economy', provider: 'openai', baseModels: DEFAULT_MODELS.openai! });
  assert.deepEqual(economy.models, DEMO_MODELS.openai);
});
