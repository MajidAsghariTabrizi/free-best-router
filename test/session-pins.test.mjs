// session-pins.test.mjs — opt-in session-pinned routing (contract: Liyuk/dsh-quota-router#1)
// Fake adapters + a deterministic clock. No real provider calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { FreeRouter, DEFAULT_CONFIG } from "../src/engine.mjs";
import { createRouterServer } from "../src/server.mjs";
import { normalizeModel } from "../src/classify.mjs";
import { SessionPins, parseSessionId } from "../src/pins.mjs";

let NOW = 1_700_000_000_000;
const clock = () => NOW;
const CAPS = { reasoning: 0.5, coding: 0.5, agentic: 0.5, tools: 0.5, structuredOutput: 0.5, vision: 0 };

function addModel(r, id, provider = "fake") {
  const m = normalizeModel({ id, name: id, pricing: { input: 0, output: 0 }, free: true, context: { input: 128000, output: 8192 }, capabilities: CAPS, finishCompat: 1 }, provider);
  m.provider = provider;
  r.models.set(r.modelKey(provider, m.id), m);
  return m;
}

const SSE = 'data: {"id":"x","choices":[{"index":0,"delta":{"content":"OK"},"finish_reason":null}]}\n\n'
  + 'data: {"id":"x","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n'
  + 'data: [DONE]\n\n';
function completion(model) {
  return { id: "x", object: "chat.completion", created: 0, model, choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "OK" } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } };
}

// Scripted adapter: scripts[model] is a queue of steps, the last step repeats.
// step: "ok" | "stream" | "hang" (never resolves until aborted) | HTTP status number
function scriptedAdapter(providerId, scripts = {}) {
  const calls = [];
  return {
    id: providerId, displayName: providerId, key: "k", configured: () => true, isProxied: () => false,
    dataPolicy: { promptRetention: "unknown", trainingUsage: "unknown", thirdPartyProvider: true },
    discoverModels: async () => [], healthCheck: async () => ({ reachable: true }),
    calls,
    execute: async ({ model, signal }) => {
      calls.push(model);
      const q = scripts[model] || ["ok"];
      const step = q.length > 1 ? q.shift() : q[0];
      if (step === "hang") return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
      if (step === "stream") return { ok: true, status: 200, headers: { get: () => null }, body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(SSE)); c.close(); } }) };
      if (typeof step === "number") return { ok: false, status: step, headers: { get: () => null }, text: async () => JSON.stringify({ error: { message: "fake " + step } }) };
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(completion(model)) };
    },
  };
}

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ port, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

function post(port, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: "/v1/chat/completions", method: "POST", headers: { "Content-Type": "application/json", ...headers } }, (res) => {
      let buf = "";
      res.on("data", (c) => (buf += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text: buf }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

async function start(opts = {}) {
  const logs = [];
  const config = {
    fallback: { ...DEFAULT_CONFIG.fallback, attemptTimeoutMs: 30 },
    sessionPins: { ...DEFAULT_CONFIG.sessionPins, ...(opts.sessionPins || {}) },
    ...(opts.config || {}),
  };
  const r = new FreeRouter({ clock, rng: opts.rng || (() => 1), config, logger: (ev, extra) => logs.push(String(ev) + " " + (extra ? JSON.stringify(extra) : "")) });
  const adapter = scriptedAdapter("fake", opts.scripts || {});
  r.providerHealth.set("fake", { state: "healthy", cooldownUntil: 0, consecutiveErrors: 0, lastError: null, lastErrorAt: 0, proxied: false });
  for (const id of opts.models || ["a:free", "b:free", "c:free"]) addModel(r, id);
  const server = createRouterServer(r, [adapter]);
  const { port, close } = await listen(server);
  const send = (headers = {}, body = {}) => post(port, { model: "free-best", messages: [{ role: "user", content: "hi" }], ...body }, headers);
  return { r, adapter, port, close, send, logs };
}

const S = (id) => ({ "x-free-router-session": id });
const callsTo = (h, model) => h.adapter.calls.filter((m) => m === model).length;
const pinOf = (h, id) => h.r.pins.get(id); // touches recency; use pins.map for order-sensitive checks
const modelOf = (h, id) => h.r.models.get(h.r.modelKey("fake", id));
const TASK = { purpose: "coding-agent", hasTools: false, hasImages: false, hasStructured: false, largeContext: false, estimatedInputTokens: 1 };

test("1. first successful request with a session header creates a pin (served by normal ranking)", async (t) => {
  const h = await start(); t.after(h.close);
  const res = await h.send(S("s1"));
  assert.equal(res.status, 200);
  assert.equal(res.headers["x-free-router-model"], "fake/a:free");
  assert.equal(res.headers["x-free-router-pinned"], "false");
  const p = pinOf(h, "s1");
  assert.deepEqual([p.provider, p.model, p.version], ["fake", "a:free", 1]);
  assert.equal(h.r.pins.size, 1);
});

test("2. second request for the same session is served by the pin even when ranking now prefers another model", async (t) => {
  const h = await start(); t.after(h.close);
  await h.send(S("s1"));
  for (let i = 0; i < 5; i++) h.r.recordOutcome("fake", "b:free", { type: "success", latencyMs: 10 });
  h.r.recordOutcome("fake", "a:free", { type: "server_error", latencyMs: 50 });
  assert.equal(h.r.select(TASK).candidate.model, "b:free", "ranking moved on from the pinned model");
  const res = await h.send(S("s1"));
  assert.equal(res.headers["x-free-router-model"], "fake/a:free");
  assert.equal(res.headers["x-free-router-pinned"], "true");
  assert.equal(res.headers["x-free-router-explored"], "false");
});

test("3. different sessions can pin different models", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", 500, "ok"] } }); t.after(h.close);
  const r1 = await h.send(S("s1"));
  assert.equal(r1.headers["x-free-router-model"], "fake/a:free");
  const r2 = await h.send(S("s2"));
  assert.equal(r2.headers["x-free-router-model"], "fake/b:free");
  assert.equal(r2.headers["x-free-router-pinned"], "false");
  assert.equal(pinOf(h, "s1").model, "a:free");
  assert.equal(pinOf(h, "s2").model, "b:free");
  assert.equal(h.r.pins.size, 2);
});

test("4. session-id requests bypass exploration on every turn; header-less requests keep it", async (t) => {
  const h = await start({ rng: () => 0 }); t.after(h.close); // explore whenever allowed
  const r0 = await h.send(S("s1"));
  assert.equal(r0.headers["x-free-router-explored"], "false", "turn 1 with a session id must not explore");
  assert.equal(r0.headers["x-free-router-model"], "fake/a:free", "incumbent, not an exploration pick");
  assert.equal(r0.headers["x-free-router-pinned"], "false", "no pin existed yet");
  const r1 = await h.send(S("s1"));
  assert.equal(r1.headers["x-free-router-model"], "fake/a:free");
  assert.equal(r1.headers["x-free-router-explored"], "false");
  assert.equal(r1.headers["x-free-router-pinned"], "true");
  const r2 = await h.send({});
  assert.equal(r2.headers["x-free-router-explored"], "true", "legacy exploration untouched without the header");
  assert.equal(h.r.exploration.attempts, 1, "exactly one exploration happened: the header-less request");
});

test("4b. turn-1 regression (review on #5): a brand-new session starts on the incumbent and reuses its pin", async (t) => {
  const h = await start({ rng: () => 0 }); t.after(h.close);
  const first = await h.send(S("brand-new"));
  assert.equal(first.headers["x-free-router-explored"], "false");
  assert.equal(first.headers["x-free-router-model"], "fake/a:free");
  assert.equal(pinOf(h, "brand-new").model, "a:free", "pinned to the incumbent, not to an exploration pick");
  const second = await h.send(S("brand-new"));
  assert.equal(second.headers["x-free-router-pinned"], "true");
  assert.equal(second.headers["x-free-router-model"], "fake/a:free");
});

test("4c. transient failover re-pins and a 429 on the pin falls back immediately, with no exploration anywhere", async (t) => {
  const h = await start({ rng: () => 0, scripts: { "a:free": ["ok", "ok", 500, 500], "b:free": ["ok", 429] } }); t.after(h.close);
  await h.send(S("s1"));
  assert.equal((await h.send(S("s1"))).headers["x-free-router-pinned"], "true");
  const r3 = await h.send(S("s1")); // a: 500 -> one retry -> 500 -> b serves -> re-pin
  assert.equal(callsTo(h, "a:free"), 4, "1 (pin) + 1 (served) + pinned attempt + exactly one retry");
  assert.equal(r3.headers["x-free-router-model"], "fake/b:free");
  assert.equal(r3.headers["x-free-router-pinned"], "false");
  assert.equal(r3.headers["x-free-router-explored"], "false");
  assert.equal(pinOf(h, "s1").model, "b:free");
  const bBefore = callsTo(h, "b:free");
  const r4 = await h.send(S("s1")); // b: 429 -> zero retries -> next eligible candidate
  assert.equal(callsTo(h, "b:free"), bBefore + 1, "zero retries on a rate-limited pin");
  assert.equal(r4.status, 200);
  assert.equal(r4.headers["x-free-router-pinned"], "false");
  assert.ok(["fake/a:free", "fake/c:free"].includes(r4.headers["x-free-router-model"]), "served by another free candidate");
  assert.notEqual(pinOf(h, "s1").model, "b:free");
  assert.equal(h.r.exploration.attempts, 0, "a session-id request never explored, even across failover");
});

test("5. unknown or invalid session ids use normal ranking and create no bogus state", async (t) => {
  const h = await start(); t.after(h.close);
  const r1 = await h.send(S("never-seen"));
  assert.equal(r1.headers["x-free-router-pinned"], "false");
  assert.equal(r1.headers["x-free-router-model"], "fake/a:free");
  const long = "x".repeat(129);
  for (const id of [long, "has space!", "a,b"]) {
    const r = await h.send({ "x-free-router-session": id });
    assert.equal(r.status, 200);
    assert.equal(r.headers["x-free-router-pinned"], undefined, "malformed header -> legacy path, no new headers");
  }
  assert.equal(h.r.pins.size, 1);
  assert.equal(parseSessionId(long), null);
  assert.equal(parseSessionId("a,b"), null);
  assert.equal(parseSessionId(undefined), null);
  assert.equal(parseSessionId("  ok.id:1  "), "ok.id:1");
  assert.equal(parseSessionId("x".repeat(128)).length, 128);
});

test("6. pins expire after the 30-minute idle TTL and are refreshed by use", async (t) => {
  const h = await start(); t.after(h.close);
  await h.send(S("s1"));
  NOW += 20 * 60_000;
  assert.equal((await h.send(S("s1"))).headers["x-free-router-pinned"], "true", "touched at +20m");
  NOW += 20 * 60_000;
  assert.equal((await h.send(S("s1"))).headers["x-free-router-pinned"], "true", "idle, not absolute: alive at +40m");
  NOW += 31 * 60_000;
  const r3 = await h.send(S("s1"));
  assert.equal(r3.headers["x-free-router-pinned"], "false", "expired after 31 idle minutes -> normal ranking -> re-pinned");
  assert.ok(h.r.pins.stats.expirations >= 1);
  assert.equal(pinOf(h, "s1").version, 1);
});

test("7. LRU eviction at capacity evicts the least recently used session", async (t) => {
  const h = await start({ sessionPins: { maxEntries: 3 } }); t.after(h.close);
  for (const id of ["s1", "s2", "s3"]) await h.send(S(id));
  assert.equal(h.r.pins.size, 3);
  await h.send(S("s1")); // touch s1 -> s2 is now LRU
  await h.send(S("s4")); // over capacity -> s2 evicted
  assert.equal(h.r.pins.size, 3);
  assert.equal(h.r.pins.map.has("s2"), false);
  for (const id of ["s1", "s3", "s4"]) assert.equal(h.r.pins.map.has(id), true, id);
  assert.equal(h.r.pins.stats.evictions, 1);
});

test("8. a pinned model that became unhealthy (cooldown) is skipped and the session re-pins", async (t) => {
  const h = await start(); t.after(h.close);
  await h.send(S("s1"));
  const a = modelOf(h, "a:free");
  a.health.state = "unavailable";
  a.health.cooldownUntil = NOW + 60_000;
  const sel = h.r.selectPinned(TASK, { provider: "fake", model: "a:free" });
  assert.equal(sel.ok, false);
  assert.equal(sel.reason, "unavailable");
  const res = await h.send(S("s1"));
  assert.equal(res.headers["x-free-router-model"], "fake/b:free");
  assert.equal(res.headers["x-free-router-pinned"], "false");
  assert.equal(pinOf(h, "s1").model, "b:free");
});

test("9. pinned model returning 429: immediate failover, zero pinned retries", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", 429] } }); t.after(h.close);
  await h.send(S("s1"));
  assert.equal(callsTo(h, "a:free"), 1);
  const res = await h.send(S("s1"));
  assert.equal(callsTo(h, "a:free"), 2, "exactly one hit on the rate-limited pinned model");
  assert.equal(res.headers["x-free-router-model"], "fake/b:free");
  assert.equal(res.headers["x-free-router-pinned"], "false");
  const a = modelOf(h, "a:free");
  assert.equal(a.runtime.rateLimitCount, 1, "failed pinned attempt recorded in runtime learning");
  assert.equal(a.health.state, "cooldown", "existing cooldown policy applied");
  assert.equal(pinOf(h, "s1").model, "b:free");
});

test("10. pinned model returning 5xx: exactly one retry before failover", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", 500, 500] } }); t.after(h.close);
  await h.send(S("s1"));
  const res = await h.send(S("s1"));
  assert.equal(callsTo(h, "a:free"), 3, "1 (pin) + pinned attempt + exactly one retry");
  assert.equal(res.headers["x-free-router-model"], "fake/b:free");
  assert.equal(res.headers["x-free-router-pinned"], "false");
  assert.equal(modelOf(h, "a:free").runtime.failures, 2, "both transient failures recorded");
});

test("10b. a pinned retry that succeeds is served by the pin", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", 500, "ok"] } }); t.after(h.close);
  await h.send(S("s1"));
  const res = await h.send(S("s1"));
  assert.equal(callsTo(h, "a:free"), 3);
  assert.equal(res.headers["x-free-router-model"], "fake/a:free");
  assert.equal(res.headers["x-free-router-pinned"], "true");
  assert.equal(pinOf(h, "s1").model, "a:free");
});

test("11. pinned model timing out: exactly one retry before failover", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", "hang", "hang"] } }); t.after(h.close);
  await h.send(S("s1"));
  const t0 = Date.now();
  const res = await h.send(S("s1"));
  assert.ok(Date.now() - t0 < 5_000, "bounded by attempt timeout, not a hang");
  assert.equal(callsTo(h, "a:free"), 3);
  assert.equal(res.headers["x-free-router-model"], "fake/b:free");
  assert.equal(res.headers["x-free-router-pinned"], "false");
  assert.equal(modelOf(h, "a:free").runtime.timeoutCount, 2);
});

test("11b. a pinned retry after a timeout succeeds is served by the pin", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", "hang", "ok"] } }); t.after(h.close);
  await h.send(S("s1"));
  const res = await h.send(S("s1"));
  assert.equal(callsTo(h, "a:free"), 3);
  assert.equal(res.headers["x-free-router-model"], "fake/a:free");
  assert.equal(res.headers["x-free-router-pinned"], "true");
});

test("12. a successful failover updates the pin to the new model (version bumps)", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", 500, 500] } }); t.after(h.close);
  await h.send(S("s1"));
  const v1 = pinOf(h, "s1").version;
  await h.send(S("s1"));
  const p = pinOf(h, "s1");
  assert.equal(p.model, "b:free");
  assert.equal(p.version, v1 + 1);
});

test("13. requests without the session header keep legacy behaviour (no new headers, no pins)", async (t) => {
  const h = await start({ rng: () => 0 }); t.after(h.close);
  const res = await h.send({});
  assert.equal(res.status, 200);
  assert.equal(res.headers["x-free-router-pinned"], undefined);
  assert.equal(res.headers["x-free-router-explored"], "true");
  assert.equal(h.r.pins.size, 0);
  assert.equal(h.r.pins.stats.writes, 0);
});

test("14. streaming: a pinned stream is served by the pin; a 429 failover stream re-pins", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", "stream", 429, "stream"], "b:free": ["stream"] } }); t.after(h.close);
  await h.send(S("s1"));
  const s1 = await h.send(S("s1"), { stream: true });
  assert.equal(s1.status, 200);
  assert.ok(s1.text.includes("data: [DONE]"));
  assert.equal(s1.headers["x-free-router-model"], "fake/a:free");
  assert.equal(s1.headers["x-free-router-pinned"], "true");
  const s2 = await h.send(S("s1"), { stream: true });
  assert.ok(s2.text.includes("data: [DONE]"));
  assert.equal(s2.headers["x-free-router-model"], "fake/b:free");
  assert.equal(s2.headers["x-free-router-pinned"], "false");
  assert.equal(pinOf(h, "s1").model, "b:free");
});

test("14b. streaming: a transient failure before any byte is written is retried on the pin", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", 500, "stream"] } }); t.after(h.close);
  await h.send(S("s1"));
  const s = await h.send(S("s1"), { stream: true });
  assert.ok(s.text.includes("data: [DONE]"));
  assert.equal(callsTo(h, "a:free"), 3);
  assert.equal(s.headers["x-free-router-pinned"], "true");
});

test("15. x-free-router-pinned reflects whether the FINAL attempt was served by the pin", async (t) => {
  const h = await start({ scripts: { "a:free": ["ok", "ok", 500, 500], "b:free": [500], "c:free": [500] } }); t.after(h.close);
  const r0 = await h.send(S("s1"));
  assert.equal(r0.headers["x-free-router-pinned"], "false", "created by ranking, not by a pin");
  assert.equal((await h.send(S("s1"))).headers["x-free-router-pinned"], "true");
  const r2 = await h.send(S("s1")); // pinned a: 500, retry 500 -> b 500 -> c 500 -> 502
  assert.equal(r2.status, 502);
  assert.equal(r2.headers["x-free-router-pinned"], "false");
  assert.equal(callsTo(h, "a:free"), 4);
  const r3 = await h.send(S("unknown"));
  assert.equal(r3.status, 502);
  assert.equal(r3.headers["x-free-router-pinned"], "false");
});

test("16. raw session identifiers are never logged or exposed in diagnostics", async (t) => {
  const id = "secret-session-42";
  const h = await start(); t.after(h.close);
  await h.send(S(id));
  await h.send(S(id));
  assert.equal(h.logs.some((l) => l.includes(id) || l.includes("secret")), false);
  const d = JSON.stringify(h.r.diagnostics());
  assert.equal(d.includes(id), false);
  assert.equal(d.includes("secret"), false);
  assert.equal(h.r.diagnostics().sessionPins.entries, 1);
  assert.equal(h.r.diagnostics().sessionPins.idleTtlMs, 30 * 60_000);
});

test("17. concurrent requests for one session leave consistent state; stale writes cannot overwrite a newer pin", async (t) => {
  const h = await start(); t.after(h.close);
  const results = await Promise.all(Array.from({ length: 25 }, () => h.send(S("cc"))));
  assert.ok(results.every((r) => r.status === 200));
  assert.equal(h.r.pins.size, 1);
  assert.equal(h.r.pins.map.get("cc").model, "a:free");
  const p = new SessionPins({ maxEntries: 10, idleTtlMs: 1000, clock });
  assert.equal(p.set("s", "fake", "a:free"), true);
  assert.equal(p.set("s", "fake", "b:free", { ifVersion: 1 }), true);
  assert.equal(p.set("s", "fake", "c:free", { ifVersion: 1 }), false, "stale write rejected");
  assert.deepEqual([p.get("s").model, p.get("s").version], ["b:free", 2]);
  assert.equal(p.stats.rejectedWrites, 1);
});

test("18. SessionPins is bounded: LRU eviction, idle TTL, touch", () => {
  let now = 0;
  const p = new SessionPins({ maxEntries: 3, idleTtlMs: 1000, clock: () => now });
  for (const id of ["s1", "s2", "s3", "s4", "s5"]) p.set(id, "fake", id);
  assert.equal(p.size, 3);
  assert.equal(p.stats.evictions, 2);
  assert.equal(p.get("s1"), null);
  assert.ok(p.get("s5"));
  now = 1001;
  assert.equal(p.get("s5"), null, "expired");
  p.set("k", "fake", "k");
  now = 900;
  assert.equal(p.touch("k"), true);
  now = 1500;
  assert.equal(p.touch("k"), true, "idle refresh keeps it alive");
  now = 3000;
  assert.equal(p.touch("k"), false, "idle for > ttl -> expired");
  assert.equal(p.size <= 3, true);
});
