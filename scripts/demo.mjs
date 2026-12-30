#!/usr/bin/env node
// Deterministic, offline fallback demonstration for Free Best Router.
//
// SIMULATED PROVIDERS: two in-memory adapters (no network, no API keys, no live
// benchmarks). The request goes through the real routing engine and HTTP server:
// discover -> rank -> attempt -> 429 -> cooldown -> fallback -> success.
//
// Run: node scripts/demo.mjs
import http from "node:http";
import { FreeRouter } from "../src/engine.mjs";
import { createRouterServer } from "../src/server.mjs";
import { normalizeModel } from "../src/classify.mjs";

const line = (s = "") => console.log(s);
let attemptNo = 0;

function simulatedAdapter(providerId, { failFirstWith429 = false } = {}) {
  let calls = 0;
  return {
    id: providerId,
    displayName: providerId,
    key: "simulated",
    configured: () => true,
    isProxied: () => false,
    dataPolicy: { promptRetention: "unknown", trainingUsage: "unknown", thirdPartyProvider: true },
    discoverModels: async () => [],
    healthCheck: async () => ({ reachable: true }),
    calls: () => calls,
    execute: async ({ model }) => {
      calls += 1;
      attemptNo += 1;
      if (failFirstWith429 && calls === 1) {
        line(`   attempt ${attemptNo}: ${providerId}/${model} -> HTTP 429 (simulated rate limit; route will cool down)`);
        return {
          ok: false,
          status: 429,
          headers: { get: (k) => (k.toLowerCase() === "retry-after" ? "60" : null) },
          text: async () => JSON.stringify({ error: { message: "simulated rate limit" } }),
        };
      }
      line(`   attempt ${attemptNo}: ${providerId}/${model} -> HTTP 200 (finish_reason: stop)`);
      const body = {
        id: "chatcmpl-simulated",
        object: "chat.completion",
        created: 0,
        model: `${providerId}/${model}`,
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: `OK from ${providerId}` } }],
        usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
      };
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body) };
    },
  };
}

function addModel(router, provider, id, caps) {
  const m = normalizeModel({
    id, name: id, pricing: { input: 0, output: 0 }, free: true,
    context: { input: 128000, output: 8192 },
    capabilities: caps,
    finishCompat: 1,
  }, provider);
  m.provider = provider;
  router.models.set(router.modelKey(provider, m.id), m);
}

function post(port, path, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method: "POST", headers: { "Content-Type": "application/json" } }, (res) => {
      let buf = "";
      res.on("data", (c) => (buf += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text: buf }));
    });
    req.on("error", reject);
    req.write(JSON.stringify(body));
    req.end();
  });
}

async function main() {
  line("Free Best Router — fallback demo (SIMULATED providers; offline; no API keys)");
  line("Real engine + HTTP server; adapters are in-memory fakes. Not live provider performance.");
  line("");

  const router = new FreeRouter({
    clock: () => 1_000_000_000,
    rng: () => 1,
    config: {
      strategy: { explorationRate: 0 },
      fallback: { enabled: true, maxDepth: 4, attemptTimeoutMs: 2000 },
      health: { cooldownEnabled: true, maxCooldownSec: 60, cooldownByType: { rate_limit: 60000, server_error: 60000 } },
    },
  });
  const flaky = simulatedAdapter("simflaky", { failFirstWith429: true });
  const steady = simulatedAdapter("simsteady");
  for (const a of [flaky, steady]) {
    router.providerHealth.set(a.id, { state: "healthy", cooldownUntil: 0, consecutiveErrors: 0, lastError: null, lastErrorAt: 0, proxied: false });
  }
  // The flaky route has the higher capability prior, so it is tried first.
  addModel(router, "simflaky", "flaky:free", { reasoning: 0.85, coding: 0.95, agentic: 0.85, tools: 0.85, structuredOutput: 0.8, vision: 0 });
  addModel(router, "simsteady", "steady:free", { reasoning: 0.7, coding: 0.7, agentic: 0.7, tools: 0.7, structuredOutput: 0.7, vision: 0 });

  line("1. Eligible free models (discover → free-only filter → rank):");
  for (const [key, m] of router.models) line(`   - ${key}  free=${m.free}`);
  line("");

  const server = createRouterServer(router, [flaky, steady]);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    line("2. POST /v1/chat/completions  (model: free-best)");
    const res = await post(port, "/v1/chat/completions", {
      model: "free-best",
      messages: [{ role: "user", content: "Reply with OK" }],
      max_tokens: 8,
    });
    const json = JSON.parse(res.text);
    line("");
    line(`3. Router responded HTTP ${res.status} (client kept the same endpoint and model)`);
    line(`   x-free-router-model: ${res.headers["x-free-router-model"]}`);
    line(`   x-free-router-route: ${res.headers["x-free-router-route"]}`);
    line(`   content: ${json.choices?.[0]?.message?.content}`);
    line("");
    line("4. Route health after the request:");
    for (const [provider, id] of [["simflaky", "flaky:free"], ["simsteady", "steady:free"]]) {
      const m = router.models.get(router.modelKey(provider, id));
      const h = (m && m.health) || {};
      const cooling = h.cooldownUntil > 1_000_000_000 ? `, cooldown ${Math.ceil((h.cooldownUntil - 1_000_000_000) / 1000)}s` : "";
      line(`   - ${provider}/${id}: ${h.state || "unknown"}${cooling}`);
    }
    line("");
    line("Demo complete. This is a deterministic simulation of the fallback path, not a live benchmark.");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
