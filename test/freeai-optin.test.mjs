import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { FreeAIAdapter } from '../providers/index.mjs';

// The opt-in guarantee for FreeAI: a key exported for another client must never be
// enough to enable the provider, and the shipped config keeps it disabled. The adapter
// also takes a baseUrl override like every other OpenAI-compatible adapter.
test('FreeAI is disabled by default and the adapter defaults to the documented base URL', async () => {
  const cfg = JSON.parse(readFileSync(new URL('../config.json', import.meta.url), 'utf8'));
  assert.equal(cfg.providers.freeai.enabled, false);
  assert.equal(cfg.providers.freeai.apiKeyEnv, 'FREEAI_API_KEY');
  assert.equal(cfg.providers.freeai.baseUrl, 'https://www.freeai.com/api/v1');
  assert.equal(cfg.routing.policy.freeOnly, true);
  assert.equal(cfg.routing.policy.paidFallback, false);

  const a = new FreeAIAdapter({ key: 'k' });
  assert.equal(a.configured(), true);
  assert.equal(a.baseUrl, 'https://www.freeai.com/api/v1');
  const b = new FreeAIAdapter({ key: 'k', baseUrl: 'https://proxy.example/api/v1' });
  assert.equal(b.baseUrl, 'https://proxy.example/api/v1');
  await a.dispatcher.close();
  await b.dispatcher.close();
});

// src/index.mjs binds the server at import time, so unit tests do not import it. Guard
// the wiring itself: FreeAIAdapter exists only inside the enabled === true gate, so a
// refactor cannot turn "a key is present" into "the provider is on".
test('src/index.mjs constructs FreeAIAdapter only behind config.providers.freeai.enabled === true', () => {
  const src = readFileSync(new URL('../src/index.mjs', import.meta.url), 'utf8');
  const gate = src.indexOf('config.providers?.freeai?.enabled === true');
  const ctor = src.indexOf('new FreeAIAdapter(');
  assert.ok(gate > 0, 'the enabled gate is missing from src/index.mjs');
  assert.ok(ctor > gate, 'FreeAIAdapter is constructed outside the enabled gate');
  assert.equal((src.match(/new FreeAIAdapter\(/g) || []).length, 1, 'exactly one construction site');
});
