# Automatic fallback after HTTP 429 (and other provider failures)

Free models fail in predictable ways: HTTP 429 rate limits, 5xx errors, timeouts, transport errors, unusable finish reasons, or a model disappearing from the catalog. This page explains what Free Best Router does when that happens and how to see it.

## What happens on one request

1. **Select** — the engine ranks eligible free candidates (free-only policy, capability fit, measured reliability, latency, context fit). At most `routing.fallback.maxDepth` attempts per request (default **4**), each bounded by `routing.fallback.attemptTimeoutMs` (default **45000** ms).
2. **Attempt** — the request goes to the selected `provider/model`.
3. **Classify** — HTTP 429 → `rate_limit`; 5xx → `server_error`; timeout/transport → `timeout`/`transport`; 404 → `model_not_found`; other 4xx → `client_error`; bad finish → `finish_error`.
4. **Cool down** — the failed route gets an exponential per-type cooldown from `routing.health.cooldownByType` in `config.json` (e.g. `rate_limit` starts at 60 s, capped at 8 minutes; `model_not_found` up to 1 hour).
5. **Fall back** — the next healthy candidate is tried inside the same client request. The client keeps the same endpoint (`http://127.0.0.1:4098/v1`) and model (`free-best`).
6. **Report** — a successful response carries `x-free-router-model` (the `provider/model` that served it). If nothing can serve the request, the router answers 502/429 and sets `Retry-After` and/or `x-free-router-next-eligible` when it can determine them.

A route in cooldown is skipped until the cooldown expires; other candidates are unaffected. Exploration (5% of header-less requests by default) picks a non-incumbent candidate only if it still satisfies every hard requirement.

## See it deterministically (simulated, offline)

```sh
node scripts/demo.mjs        # or: npm run demo
```

Two in-memory simulated providers run through the real engine and HTTP server: the top-ranked route answers HTTP 429, enters a 60 s cooldown, and the same request succeeds on the next free route (`x-free-router-model: simsteady/steady:free`). This is a simulation, not a live benchmark. See [`docs/demo.md`](demo.md).

## When you are the client

- Keep one endpoint and model: `baseURL = http://127.0.0.1:4098/v1`, `model = free-best`. Do not build per-provider retry logic; the router already tries up to 4 candidates.
- If you still get 502/429, read `Retry-After` (seconds) and `x-free-router-next-eligible` (the model expected to recover soonest) and retry after that delay. Adding another free provider key (or a local Ollama/LM Studio server) widens the pool.
- Session pinning (opt-in): requests with `x-free-router-session` stay on the model that last succeeded while it passes the normal free/health/cooldown filters. On a pinned model, a 5xx/timeout gets exactly one retry on the same model, a 429 falls through immediately, and a successful failover re-pins. Pins expire after 30 minutes idle.
- Cold free-tier inference can take seconds; set client timeouts generously (README suggests 120 s+), while `attemptTimeoutMs` bounds each upstream attempt.

## Limits

- Free-only policy: `routing.policy.freeOnly: true` and `paidFallback: false` by default; the router will not silently move you to a paid model.
- No live provider latency/error measurements are claimed here; behavior above is covered by the offline test suite (`npm test`, 89 tests) and the simulated demo.
