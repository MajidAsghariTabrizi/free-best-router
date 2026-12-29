import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MockAgent } from 'undici';
import { FreeAIAdapter } from '../providers/index.mjs';
import { FreeRouter } from '../src/engine.mjs';

test('FreeAI needs its own key and a free Auto route from the catalog', async (t) => {
  const adapter = new FreeAIAdapter();
  t.after(() => adapter.dispatcher.close());
  assert.equal(adapter.configured(), false);
  assert.equal(adapter.freeMatcher({ id: 'auto/coding:free', free: true }), true);
  assert.equal(adapter.freeMatcher({ id: 'auto/coding:free', free: false }), false);
  assert.equal(adapter.freeMatcher({ id: 'auto/chat:free' }), false);
  assert.equal(adapter.freeMatcher({ id: 'auto/other:free', free: true }), false);
  assert.equal(adapter.freeMatcher({ id: 'paid', free: false }), false);
});

test('FreeAI discovers free routes for tool requests and sends the exact model ID', async (t) => {
  const adapter = new FreeAIAdapter({ key: 'test-token' });
  assert.equal(adapter.configured(), true);
  await adapter.dispatcher.close();
  const mock = new MockAgent();
  mock.disableNetConnect();
  t.after(() => mock.close());
  adapter.dispatcher = mock;
  const api = mock.get('https://www.freeai.com');
  const headers = { authorization: 'Bearer test-token' };
  const ids = ['auto/coding:free', 'auto/chat:free', 'auto/reasoning:free'];
  api.intercept({ path: '/api/v1/models', headers }).reply(200, {
    data: [
      ...ids.map((id) => ({ id, free: true, context_length: 128000 })),
      { id: 'other:free', free: true }, { id: 'paid', free: false },
    ],
  });

  const router = new FreeRouter({ adapters: [adapter] });
  await router.refreshCatalogs({ force: true });
  const ranked = router.rankCandidates({ purpose: 'coding-agent', hasTools: true });
  assert.deepEqual(ranked.map(({ model }) => model.id).sort(), [...ids].sort());
  const model = router.models.get('freeai/auto/coding:free');
  assert.deepEqual(model.pricing, { input: 0, output: 0 });
  assert.deepEqual(model.context, { inputTokens: 128000, outputTokens: 16000 });
  assert.equal(model.dataPolicy.trainingUsage, 'provider-dependent');

  const body = { model: 'free-best', messages: [{ role: 'user', content: 'Hello' }], stream: false };
  api.intercept({
    path: '/api/v1/chat/completions', method: 'POST', headers,
    body: JSON.stringify({ ...body, model: 'auto/coding:free' }),
  }).reply(200, { choices: [{ message: { content: 'Hi' } }] });
  const response = await adapter.execute({ model: model.id, body });
  assert.equal((await response.json()).choices[0].message.content, 'Hi');
  mock.assertNoPendingInterceptors();
});
