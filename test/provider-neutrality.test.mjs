import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as Providers from '../providers/index.mjs';
import { ExampleAdapter, EXAMPLE_FREE_IDS } from '../providers/_template.mjs';

// Routing policy and HTTP handling are expected to stay provider-agnostic. This is a
// LIMITED static guard, not a proof of neutrality: it scans code text for the IDs
// below, checks routing config keys against an allowlist, and checks the adapter
// template's matcher. Provider knowledge belongs in providers/<name>.mjs (and, for
// static capability priors, in classify.mjs model tables, which are neutral data).
const PROVIDER_IDS = ['openrouter', 'opencode', 'deepseek', 'groq', 'cerebras', 'mistral', 'freeai', 'ollama', 'local'];

// Minimal JS scanner: strips // and /* */ comments that are outside string or
// template literals, so comment markers inside strings and string quotes inside
// comments do not confuse it. Regex literals are not parsed; this is a heuristic.
function stripComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    if (c === '/' && d === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const quote = c;
      out += c;
      i++;
      while (i < n) {
        const ch = src[i];
        out += ch;
        i++;
        if (ch === '\\') {
          if (i < n) {
            out += src[i];
            i++;
          }
          continue;
        }
        if (ch === quote) break;
      }
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

// Prefix match for most IDs: catches `'openrouter'`, `OpenRouterAdapter`, `freeai/...`.
// "local" is matched as a word (or LocalAdapter) so `localhost`/`locale` do not trigger it.
function patternFor(id) {
  return id === 'local' ? /\blocal(?:Adapter)?\b/i : new RegExp(`\\b${id}`, 'i');
}

function findProviderRefs(src) {
  const code = stripComments(src);
  return PROVIDER_IDS.filter((id) => patternFor(id).test(code));
}

test('guard self-test: forbidden references are detected; comments and string contents are handled', () => {
  assert.deepEqual(findProviderRefs("const a = new OpenRouterAdapter();"), ['openrouter']);
  assert.deepEqual(findProviderRefs("if (provider === 'freeai') return null;"), ['freeai']);
  assert.deepEqual(findProviderRefs("const adapter = new LocalAdapter({});"), ['local']);
  // comments are ignored
  assert.deepEqual(findProviderRefs("// OpenRouter waits in a queue\nconst ok = 1;"), []);
  assert.deepEqual(findProviderRefs("/* openrouter */\nconst ok = 1;"), []);
  assert.deepEqual(findProviderRefs("const x = 1; // trailing openrouter comment"), []);
  // comment markers inside strings are string content, not comments
  assert.deepEqual(findProviderRefs("const s = '/* not a comment */';\nconst url = 'https://example.com/a//b';"), []);
  // a quote inside a comment does not start a string that swallows executable code
  assert.deepEqual(findProviderRefs("/* it's a comment */\nconst id = 'freeai';"), ['freeai']);
  assert.deepEqual(findProviderRefs("const s = \"/* x */\";\nconst p = 'openrouter';"), ['openrouter']);
  // localhost/locale do not trigger the "local" guard
  assert.deepEqual(findProviderRefs("const host = 'localhost'; const loc = /locale/i;"), []);
});

test('provider guard IDs cover every exported adapter runtime .id', (t) => {
  const exports = Object.entries(Providers).filter(
    ([name, value]) => name.endsWith('Adapter') && name !== 'OpenAICompatibleAdapter' && typeof value === 'function',
  );
  assert.ok(exports.length >= 8, `expected provider adapters, got ${exports.map(([n]) => n).join(', ')}`);
  for (const [name, Adapter] of exports) {
    const adapter = new Adapter({ key: 'test-only-key', baseUrl: 'http://127.0.0.1:9/v1' });
    t.after(() => {
      try {
        adapter.dispatcher?.close?.();
      } catch {}
    });
    assert.equal(typeof adapter.id, 'string', `${name} must expose a string id`);
    assert.ok(PROVIDER_IDS.includes(adapter.id), `PROVIDER_IDS is missing adapter runtime id "${adapter.id}" (${name}); update the guard list`);
  }
});

for (const file of ['engine.mjs', 'pins.mjs', 'server.mjs']) {
  test(`${file} contains no provider-specific IDs`, () => {
    const src = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    assert.deepEqual(findProviderRefs(src), [], `src/${file} must not reference provider IDs`);
  });
}

test('the FreeAI adapter has no provider-specific overrides in src/classify.mjs', () => {
  const classify = stripComments(readFileSync(new URL('../src/classify.mjs', import.meta.url), 'utf8'));
  assert.equal(/\bfreeai\b/i.test(classify), false, 'classify.mjs must not special-case the freeai provider');
});

test('config.json routing uses only allowlisted keys and names no provider', () => {
  const cfg = JSON.parse(readFileSync(new URL('../config.json', import.meta.url), 'utf8'));
  const routing = cfg.routing ?? {};
  const allowedKeys = new Set([
    'defaultRoute', 'policy', 'strategy', 'discovery', 'fallback', 'health', 'sessionPins', 'privacy',
    'freeOnly', 'paidFallback', 'capabilityAware', 'adaptive', 'explorationRate', 'minSamples', 'exploreGap',
    'explorePoolMax', 'enabled', 'ttlHours', 'maxDepth', 'attemptTimeoutMs', 'cooldownEnabled', 'maxCooldownSec',
    'warmUpTopN', 'cooldownByType', 'rate_limit', 'timeout', 'transport', 'server_error', 'finish_error',
    'model_not_found', 'client_error', 'maxEntries', 'idleTtlMs', 'showProviderPolicy',
  ]);
  const unexpected = [];
  const walk = (value, path) => {
    if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${path}[${i}]`));
      return;
    }
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        const childPath = `${path}.${key}`;
        if (!allowedKeys.has(key)) unexpected.push(childPath);
        walk(child, childPath);
      }
    }
  };
  walk(routing, 'routing');
  assert.deepEqual(unexpected, [], 'unexpected routing key(s) may be a provider preference or override; update the allowlist only if it is neutral');
  const policyText = JSON.stringify(routing);
  for (const id of PROVIDER_IDS) {
    assert.equal(patternFor(id).test(policyText), false, `routing config must not name provider ${id}`);
  }
});

test('adapter template is conservative but accepts an explicitly allowlisted free model', async (t) => {
  const adapter = new ExampleAdapter({ key: 'test-only-placeholder' });
  t.after(() => adapter.dispatcher.close());
  assert.equal(adapter.configured(), true);
  // Negative cases (empty allowlist).
  assert.equal(adapter.freeMatcher(null), false);
  assert.equal(adapter.freeMatcher(undefined), false);
  assert.equal(adapter.freeMatcher({}), false);
  assert.equal(adapter.freeMatcher({ id: 'some-model', free: true }), false, 'not in the allowlist');
  assert.equal(adapter.freeMatcher({ id: 'model-id-documented-as-free', free: true }), false, 'allowlist is empty by default');
  // Positive case: add an ID to the exported allowlist and check the same ID both ways.
  EXAMPLE_FREE_IDS.add('model-id-documented-as-free');
  try {
    assert.equal(adapter.freeMatcher({ id: 'model-id-documented-as-free', free: true }), true, 'allowlisted + free must pass');
    assert.equal(adapter.freeMatcher({ id: 'model-id-documented-as-free', free: false }), false, 'allowlisted but not free must fail');
    assert.equal(adapter.freeMatcher({ id: 'model-id-documented-as-free', free: 'true' }), false, 'non-boolean free signal must fail');
    assert.equal(adapter.freeMatcher({ id: 'model-id-documented-as-free' }), false, 'missing free signal must fail');
  } finally {
    EXAMPLE_FREE_IDS.delete('model-id-documented-as-free');
  }
});
