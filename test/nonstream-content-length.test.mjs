// nonstream-content-length.test.mjs — regression for pretty-printed upstream JSON.
// The non-stream proxy writes JSON.stringify(parsed) but used to declare Content-Length
// from the raw upstream text; whitespace in the upstream JSON made the body shorter than
// the header, so clients saw a truncated response. Content-Length must match the bytes sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { FreeRouter } from "../src/engine.mjs";
import { createRouterServer } from "../src/server.mjs";
import { normalizeModel } from "../src/classify.mjs";

function successAdapter(providerId, text) {
  return {
    id: providerId,
    displayName: providerId,
    key: "test-key",
    configured: () => true,
    isProxied: () => false,
    dataPolicy: { promptRetention: "unknown", trainingUsage: "unknown", thirdPartyProvider: true },
    discoverModels: async () => [],
    healthCheck: async () => ({ reachable: true }),
    execute: async () => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => text }),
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

function post(port, path, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path, method: "POST", headers: { "Content-Type": "application/json" } },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          resolve({ status: res.statusCode, headers: res.headers, buffer: buf, bytes: buf.length, text: buf.toString("utf8") });
        });
      },
    );
    req.on("error", reject);
    req.write(JSON.stringify(body));
    req.end();
  });
}

test("non-stream response sends exactly the Content-Length it declares for pretty-printed upstream JSON", async () => {
  const router = new FreeRouter({ clock: () => 1_000_000_000, rng: () => 1 });
  const upstreamBody = {
    id: "chatcmpl-pretty",
    object: "chat.completion",
    created: 0,
    model: "fake/pretty:free",
    choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "OK" } }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  };
  // Real providers send compact JSON; some gateways/proxies pretty-print it.
  const prettyText = JSON.stringify(upstreamBody, null, 2);
  assert.ok(Buffer.byteLength(prettyText) > Buffer.byteLength(JSON.stringify(upstreamBody)));
  const adapter = successAdapter("fake", prettyText);
  router.providerHealth.set("fake", { state: "healthy", cooldownUntil: 0, consecutiveErrors: 0, lastError: null, lastErrorAt: 0, proxied: false });
  const model = normalizeModel({
    id: "pretty:free", name: "x", pricing: { input: 0, output: 0 }, free: true,
    context: { input: 128000, output: 8192 },
    capabilities: { reasoning: 0.8, coding: 0.8, agentic: 0.8, tools: 0.8, structuredOutput: 0.8, vision: 0 },
    finishCompat: 1,
  }, "fake");
  model.provider = "fake";
  router.models.set(router.modelKey("fake", model.id), model);

  const server = createRouterServer(router, [adapter]);
  const { port, close } = await listen(server);
  try {
    const res = await post(port, "/v1/chat/completions", {
      model: "free-best", messages: [{ role: "user", content: "hi" }], max_tokens: 8,
    });
    assert.equal(res.status, 200);
    const declared = Number(res.headers["content-length"]);
    assert.equal(declared, res.bytes, "Content-Length must equal the number of bytes actually sent");
    assert.equal(res.buffer.byteLength, declared, "client must receive the complete body");
    const parsed = JSON.parse(res.text);
    assert.equal(parsed.choices[0].message.content, "OK");
    assert.equal(res.headers["x-free-router-model"], "fake/pretty:free");
  } finally {
    await close();
  }
});

test("non-stream non-JSON upstream text is passed through with a matching Content-Length", async () => {
  const router = new FreeRouter({ clock: () => 1_000_000_000, rng: () => 1 });
  const text = "not-json, with  spaces\n";
  const adapter = successAdapter("fake2", text);
  router.providerHealth.set("fake2", { state: "healthy", cooldownUntil: 0, consecutiveErrors: 0, lastError: null, lastErrorAt: 0, proxied: false });
  const model = normalizeModel({
    id: "raw:free", name: "x", pricing: { input: 0, output: 0 }, free: true,
    context: { input: 128000, output: 8192 },
    capabilities: { reasoning: 0.8, coding: 0.8, agentic: 0.8, tools: 0.8, structuredOutput: 0.8, vision: 0 },
    finishCompat: 1,
  }, "fake2");
  model.provider = "fake2";
  router.models.set(router.modelKey("fake2", model.id), model);
  const server = createRouterServer(router, [adapter]);
  const { port, close } = await listen(server);
  try {
    const res = await post(port, "/v1/chat/completions", { model: "free-best", messages: [{ role: "user", content: "hi" }], max_tokens: 8 });
    assert.equal(res.status, 200);
    assert.equal(res.text, text);
    assert.equal(Number(res.headers["content-length"]), res.bytes);
  } finally {
    await close();
  }
});
