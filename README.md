# Free Best Router

**One OpenAI-compatible endpoint for free-tier models, with automatic fallback.**

When an upstream model hits a rate limit, the router can try another healthy route while your app keeps the same API endpoint. When a request succeeds, inspect the response headers to see which model served it.

[Run it locally](#quick-start-60-seconds) · [Demo (simulated)](#demo-simulated) · [Website](https://majidasgharitabrizi.github.io/free-best-router/) · [OpenCode guide](docs/opencode.md) · [Provider compatibility](docs/compatibility.md) · [Read the v0.3.2 release](https://github.com/MajidAsghariTabrizi/free-best-router/releases/tag/v0.3.2)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node >= 22](https://img.shields.io/badge/node-%E2%89%A522-339933)](https://nodejs.org)
[![CI](https://github.com/MajidAsghariTabrizi/free-best-router/actions/workflows/ci.yml/badge.svg)](https://github.com/MajidAsghariTabrizi/free-best-router/actions/workflows/ci.yml)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

**At a glance:** one OpenAI-compatible endpoint (`http://127.0.0.1:4098/v1`), one model id (`free-best`), free-only by policy (`freeOnly: true`, no silent paid fallback), Node ≥ 22, one runtime dependency (`undici`), zero telemetry. Provider compatibility is evidence-based — see [`docs/compatibility.md`](docs/compatibility.md).

```text
Your App
   ↓
Free Best Router
   ↓
┌───────────────┬───────────────┬───────────────┐
│ OpenRouter    │ OpenCode/Zen  │ Other Free    │
│ Free Models   │ Free Models   │ Providers     │
└───────────────┴───────────────┴───────────────┘
```

## What is it?

**Free Best Router** is an open-source, self-hosted, OpenAI-compatible intelligent router for free AI models. You point it at the free tiers of providers you have API keys for (or leave it running with no keys at all and it will use providers that don't require authentication), and it automatically:

1. **Discovers** every free model offered by each provider
2. **Normalizes** the catalogs (different providers describe models differently)
3. **Health-checks** each model with a warm-up probe at startup
4. **Scores** every model on capability, reliability, latency, and context fit
5. **Ranks** the catalog best-first
6. **Routes** every incoming request to the best currently-healthy model
7. **Falls over** when the best model rate-limits, timeouts, or returns a finish error
8. **Cooldown-cools** unhealthy routes so the same failure doesn't repeat
9. **Explores** under-sampled candidates periodically so the winner doesn't ossify

Your application sees a single OpenAI-compatible endpoint that always returns the best answer it can from free models — no per-provider configuration, no manual failover logic, no surprise rate limits.

## Why?

Free AI models are amazing and they are a mess. They are:

- **Unreliable** — free-tier inference queues stall for 30–120 seconds
- **Rate limited** — aggressive per-minute limits that change without notice
- **Frequently unavailable** — models cycle in and out of 429/404/transport-error states hour by hour
- **Spread across many providers** — OpenRouter, OpenCode/Zen, Groq, Cerebras, Mistral, DeepSeek, FreeAI (opt-in), local Ollama, and more
- **Constantly changing** — new free models appear weekly; old ones disappear
- **Difficult to compare** — every provider exposes different capability metadata
- **Difficult to integrate** — each provider has a slightly different API contract
- **Difficult to configure manually** — keeping a working free model list is a full-time job

**Free Best Router** turns this mess into one stable endpoint.

## Features

- ✅ **OpenAI-compatible** — drop-in for any `openai-python` / `openai-node` client
- ✅ **Multi-provider** — OpenRouter, OpenCode/Zen, Groq, Cerebras, Mistral, DeepSeek, FreeAI (opt-in), local Ollama/LM Studio
- ✅ **Auto-discovery** — every provider's model catalog is fetched at startup
- ✅ **Free-only by default** — paid models are excluded unless you opt in
- ✅ **Capability-aware ranking** — coding, reasoning, tool-calling, vision, long-context
- ✅ **Runtime learning** — Wilson lower bound on success rate, time-decay penalties
- ✅ **Smart exploration** — periodically probes under-sampled healthy candidates
- ✅ **Automatic fallback** — up to 4 model attempts per request, bounded wall time
- ✅ **Per-failure-type cooldowns** — exponential backoff with per-type caps (1h for 404, 8m for 429)
- ✅ **Bounded failure** — returns 502/429 + `Retry-After` + `next_eligible_model` when pool is empty
- ✅ **Streaming** — full SSE passthrough, finish_reason + tool_calls captured
- ✅ **DeepSeek Harness integration** — drop-in OpenAI-compatible provider config
- ✅ **Self-hosted & privacy-first** — your provider keys never leave your machine
- ✅ **Zero telemetry** — the router does not phone home

## Quick start (60 seconds)

Works on Linux, macOS, and Windows (Node >= 22; CI runs Node 22/24 on Ubuntu, first boot verified on Windows).

```bash
# 1. Install
git clone https://github.com/MajidAsghariTabrizi/free-best-router.git
cd free-best-router
npm install

# 2. (Optional) Add provider keys — the router works without any keys, but having
#    at least one OpenRouter key dramatically improves the free model pool.
cp .env.example .env
# edit .env and set at least OPENROUTER_API_KEY=<your-key-here>

# 3. Start
npm start

# 4. (Optional) Verify your installation — runs the full offline test suite
npm test
```

That's it. You now have a running OpenAI-compatible router on `http://127.0.0.1:4098/v1`.

**CLI subcommands** (from a clone use `node src/cli.mjs <command>`; the published package exposes the same as `free-best-router <command>`):

- `demo` — deterministic offline fallback demo with simulated providers (no credentials, no network; `npm run demo`).
- `doctor` — check Node version, `config.json`, provider credential <em>names</em> (values are never printed), port availability and local Ollama/LM Studio endpoints (`npm run doctor`).
- `start` — start the router (default; same as `npm start`).

> **First boot takes a moment.** The router discovers and warm-up-probes every provider catalog before it is ready to serve. Poll `GET /health` until it returns `{"status":"ok"}` (typically a few seconds; longer with many providers configured).

```bash
# Health check
curl http://127.0.0.1:4098/health
# → {"status":"ok","route":"free-best"}

# List models (always returns the single route)
curl http://127.0.0.1:4098/v1/models
# → {"object":"list","data":[{"id":"free-best","object":"model","owned_by":"free-router"}]}

# Live chat completion
curl -X POST http://127.0.0.1:4098/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "free-best",
    "messages": [{"role":"user","content":"Reply with OK"}],
    "max_tokens": 8
  }'
```

> The router picks a different model every time you ask — that's the point. See `x-free-router-model` in the response headers to see which one it picked.

**Real first-boot output (captured on Windows 11 / Node 22, no API keys configured):**

```text
$ npm start
… provider discovery + warm-up probes …

$ curl http://127.0.0.1:4098/health
{"status":"ok","route":"free-best"}

$ curl http://127.0.0.1:4098/v1/models
{"object":"list","data":[{"id":"free-best","object":"model","owned_by":"free-router"}]}
```

---

**If free-best-router saves you the provider-glue code it saves us, a ⭐ on the repo helps other developers find it.** Bugs, ideas, and PRs are welcome — see [Contributing](CONTRIBUTING.md).

**See a rate-limit failover without a provider account.** After installing dependencies, run the session fixture with mocked providers. It checks that a blocked route falls back and that a successful fallback becomes the new session route.

```bash
node --test test/session-pins.test.mjs
```

If the router saves you from maintaining a list of fallback models, star the repository to keep up with releases.

## Demo (simulated)

A deterministic offline demo runs the real routing engine and HTTP server against two
in-memory fake providers (no network, no API keys; **not** a live benchmark):

![Free Best Router simulated fallback demo](docs/assets/demo.gif)

(Static fallback image: [`docs/assets/demo.svg`](docs/assets/demo.svg). Animated GIF recorded from the real `node scripts/demo.mjs` output.)

`node scripts/demo.mjs` (or `node src/cli.mjs demo` / `npm run demo`) shows the top-ranked route answering HTTP 429, that route entering
cooldown, and the same request succeeding on the next free route — the client keeps the same
endpoint and `model: "free-best"`, and `x-free-router-model` reports `simsteady/steady:free`.
Details and the real-vs-simulated table: [`docs/demo.md`](docs/demo.md).

## DeepSeek Harness

Free Best Router integrates with [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) as a first-class OpenAI-compatible provider. Add this to your DSH `settings.yaml`:

```yaml
llm-pi-ai:
  providers:
    free-router:
      displayName: Free Best Router
      api: openai-completions
      baseURL: http://127.0.0.1:4098/v1
      apiKeyEnv: FREE_ROUTER_API_KEY
      models:
        - id: free-best
```

DSH will treat the router exactly like any other OpenAI-compatible provider. Set `FREE_ROUTER_API_KEY=any-value` in DSH's environment (the router doesn't validate the inbound bearer — it uses its own provider keys from `.env`). The actual model picked by the router is recorded in `x-free-router-model` response headers and is preserved in the upstream response's `model` field, so DSH's `responseModel` is the real model id.

See [`examples/deepseek-harness/settings.yaml`](examples/deepseek-harness/settings.yaml) for a complete example.

## OpenAI-compatible API

### Endpoints

| Method | Path                     | Purpose                                                                 |
|--------|--------------------------|-------------------------------------------------------------------------|
| `GET`  | `/health`                | Liveness probe. Returns `{"status":"ok","route":"free-best"}`.          |
| `GET`  | `/v1/models`             | OpenAI-compatible model list. Returns the single `free-best` route.     |
| `POST` | `/v1/chat/completions`   | OpenAI-compatible chat completion. Streams when `stream: true`.         |
| `GET`  | `/diagnostics`           | Current winner, top 10, provider/model health, stats. JSON or text.     |
| `POST` | `/_refresh`              | Force a catalog refresh from all providers.                             |

### Response headers (every completion)

| Header                       | Meaning                                                                                  |
|------------------------------|------------------------------------------------------------------------------------------|
| `x-free-router-model`        | The actual `provider/model` id that was selected (e.g. `openrouter/llama-3.3-70b:free`). |
| `x-free-router-route`        | The route you asked for (always `free-best` for this router).                             |
| `x-free-router-explored`     | `true` if this request was sent to a non-incumbent candidate as exploration.             |
| `x-free-router-next-eligible`| On 502/429: the model id that will recover soonest.                                       |
| `Retry-After`                | On 502/429: seconds until at least one candidate is healthy again.                        |
| `x-free-router-pinned`       | Only on requests that sent `x-free-router-session`: `true` if the final attempt was served by the session's pinned model. |

### Session pinning (opt-in)

Free Best Router picks the best *currently healthy* free model per request, which is right for one-off calls but cold for multi-turn sessions: every time the pick changes, the upstream prompt/KV cache misses. Requests that carry a session header get affinity instead:

| Direction | Header | Contract |
|-----------|--------|----------|
| request   | `x-free-router-session: <id>` | Opaque id, 1–128 chars of `[A-Za-z0-9._:-]`. Anything else is ignored and the request is routed exactly like a header-less one. |
| response  | `x-free-router-pinned: true\|false` | Only present when the request carried a valid session header. `true` iff the **final** attempt that served the request was the session's pinned model. |

Behaviour:

- **Pin only after success.** The session is pinned to the concrete `provider/model` that last completed successfully; a successful failover re-pins to the new model.
- **Never bypasses policy.** A pin is honoured only while its model passes the same free-only / provider-health / cooldown filter as every other candidate; otherwise the request falls through to normal ranking.
- **No exploration.** Requests with the header never take the exploration pick — from the first turn on, before any pin exists.
- **Failure handling on the pinned model:** `5xx` and timeouts get exactly one retry on the same model, then normal ranking; `429` is never retried and falls through immediately; every other class follows the normal classification, cooldown and bounded fallback. Failed pinned attempts count toward runtime learning and cooldowns like any other attempt.
- **Bounded and process-local.** LRU of 10,000 sessions, 30-minute idle TTL, in memory only. Session ids are never logged, persisted or exposed in `/diagnostics` (counts only).

Knobs live under `routing.sessionPins` in `config.json` (`enabled`, `maxEntries`, `idleTtlMs`). Without the header nothing changes: no new response headers, no pins, exploration and fallback as before.

```bash
# first call: served by normal ranking, x-free-router-pinned: false, pin created
# second call with the same id: x-free-router-pinned: true, same x-free-router-model
curl -sD - -o /dev/null http://127.0.0.1:4098/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "x-free-router-session: my-session-1" \
  -d '{"model":"free-best","messages":[{"role":"user","content":"ping"}],"max_tokens":4}' \
  | grep -iE '^x-free-router-(model|pinned)'
```

DSH users: [`@liyuk/dsh-quota-router`](https://github.com/Liyuk/dsh-quota-router) ≥ 2.0.2 forwards this header automatically for its `sticky` profiles, so prompt-cache affinity reaches the concrete model without client changes.

> Changing how the router reads a session id? [`docs/context-selection.md`](docs/context-selection.md) lists the files affected by `parseSessionId` — `src/pins.mjs`, `src/server.mjs`, `test/session-pins.test.mjs` — with the request that produced the list and how to reproduce it.

### Python

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:4098/v1",
    api_key="any-value-not-validated",
)

response = client.chat.completions.create(
    model="free-best",
    messages=[{"role": "user", "content": "What is the capital of France?"}],
)

print(response.choices[0].message.content)
print("picked model:", response._raw_response.headers.get("x-free-router-model"))
```

### JavaScript / TypeScript

```typescript
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://127.0.0.1:4098/v1",
  apiKey: "any-value-not-validated",
});

const response = await client.chat.completions.create({
  model: "free-best",
  messages: [{ role: "user", content: "What is the capital of France?" }],
});

console.log(response.choices[0].message.content);
```

### Streaming

```python
stream = client.chat.completions.create(
    model="free-best",
    messages=[{"role": "user", "content": "Write a haiku"}],
    stream=True,
)
for chunk in stream:
    if chunk.choices[0].delta.content:
        print(chunk.choices[0].delta.content, end="")
```

## Supported providers

| Provider            | Free tier            | Auth required | Notes                                            |
|---------------------|----------------------|---------------|--------------------------------------------------|
| **OpenRouter**      | Many `:free` models  | Yes (free key) | Primary source of free frontier-class models.    |
| **OpenCode / Zen**  | Several `-free` ids  | Yes (free key) | Local install required (proxy on `127.0.0.1:4097`). |
| **Groq**            | Llama 3.1/3.3 free   | Yes (free key) | Very low latency.                                |
| **Cerebras**        | Llama / Qwen free    | Yes (free key) | Wafer-scale silicon, very low latency.           |
| **Mistral**         | Small/Nemo/Codestral | Yes (free key) | European provider.                               |
| **FreeAI**          | Three Auto routes    | Yes (free key) | Disabled by default. See setup below.            |
| **DeepSeek**        | (Paid)               | Yes (paid key) | Wired but excluded by free-only policy.          |
| **Local (Ollama / LM Studio / llama.cpp)** | Whatever you serve | No            | Auto-discovered on well-known local ports. |

To opt into FreeAI, set `providers.freeai.enabled` to `true` in `config.json`, set `FREEAI_API_KEY` to a [FreeAI token](https://www.freeai.com/settings/api), and restart. The router only admits `auto/coding:free`, `auto/chat:free`, and `auto/reasoning:free` when the [catalog](https://www.freeai.com/docs) marks them free. These routes join the normal selection and fallback pool. A session pin holds the route, but FreeAI can change the underlying model between requests. Some [upstream providers may train on prompts](https://www.freeai.com/privacy). Enable this only for data you can share.

Adding a new OpenAI-compatible provider is a 30-line file in `providers/`. See [`docs/providers.md`](docs/providers.md). Provider maintainers: see [`docs/provider-onboarding.md`](docs/provider-onboarding.md) for the onboarding contract and neutrality rules, and [`docs/compatibility.md`](docs/compatibility.md) for the provider compatibility matrix.

## Routing algorithm

```
DISCOVER → NORMALIZE → FREE FILTER → CAPABILITY FILTER → HEALTH FILTER
        → QUALITY RANK → TASK RANK → SELECT → ATTEMPT → RECORD OUTCOME
                                                  ↓ on failure
                                              FALLBACK (next candidate)
                                                  ↓ all candidates bad
                                          502 + Retry-After
```

### Total score (mission #11)

```
total = capability_fit*0.25 + agentic_quality*0.20 + reliability*0.20
      + coding_quality*0.15 + context_fit*0.08 + tool_quality*0.07 + latency*0.05
```

Hard requirements (must all pass): `free`, provider reachable, `code_generation`, `tool_calling`; `vision` when images are present; `long_context` for repo-wide tasks. Exploration is 5% (configurable) — 5% of requests go to a non-incumbent top-half candidate that still satisfies all hard requirements.

See [`docs/architecture.md`](docs/architecture.md) for the full design.

## Configuration

All runtime configuration lives in [`config.json`](config.json). The defaults are sane for most users. Common tweaks:

| Knob                              | Default | What it does                                                            |
|-----------------------------------|---------|-------------------------------------------------------------------------|
| `routing.strategy.explorationRate`| `0.05`  | Fraction of requests that probe a non-incumbent candidate.              |
| `routing.fallback.maxDepth`       | `4`     | Maximum model attempts per request.                                     |
| `routing.fallback.attemptTimeoutMs`| `45000` | Per-attempt wall time. Lower = faster failover, higher = tolerate slow upstreams. |
| `routing.health.warmUpTopN`       | `40`    | Number of top candidates probed at startup.                             |
| `routing.health.maxCooldownSec`   | `480`   | Default cooldown cap. `model_not_found`/`client_error` get 3600.        |
| `routing.sessionPins.enabled`     | `true`  | Honour `x-free-router-session` (opt-in per request; see Session pinning). |
| `routing.sessionPins.maxEntries`  | `10000` | Session-pin LRU capacity.                                                 |
| `routing.sessionPins.idleTtlMs`   | `1800000` | Idle TTL of a pin (30 min), refreshed on use.                          |
| `server.port`                     | `4098`  | Bind port. Override with `FREE_ROUTER_PORT` env.                        |

## Diagnostics

```bash
curl http://127.0.0.1:4098/diagnostics | jq
```

Returns the current winner, top 10 ranked candidates, every provider's health state, every model's runtime stats, and global counters. Use `Accept: text/plain` for a human-readable dashboard.

## Troubleshooting

**No free models are selected.**
- Check `/diagnostics` for the `providerHealth` map. Providers with no API key set will be `NOT_CONFIGURED`.
- Set at least one key in `.env`: `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `CEREBRAS_API_KEY`, `MISTRAL_API_KEY`, or `OPENCODE_ZEN_API_KEY`. FreeAI is opt-in: set `FREEAI_API_KEY` **and** `providers.freeai.enabled: true` in `config.json`.
- Free models without authentication don't exist (every free tier still requires a free account). At least one provider key is required.

**Every request returns 429 / `NO_FREE_AGENT_MODEL_AVAILABLE`.**
- All free candidates are rate-limited or on cooldown. The router returns a `Retry-After` header — wait that long.
- Add more provider keys to widen the pool.
- Lower `routing.strategy.explorationRate` if you want the incumbent to dominate more.

**First request is very slow (5–30s).**
- This is normal for the first call to a free model. The free tier queues inference and cold-loads weights. The router itself is fast.
- Increase your client timeout to 120s+. The router is designed for free-tier latency.

**`Cannot find module '../providers/index.mjs'`**
- You ran the tests from outside the repo root. Run `npm test` from the project root.

**`EADDRINUSE: address already in use :::4098`**
- Another process is on port 4098. Set `FREE_ROUTER_PORT=4099` (or another free port) and start the router.

## Documentation

- [`docs/architecture.md`](docs/architecture.md) - full system design, scoring math, state machines
- [`docs/providers.md`](docs/providers.md) - how to add a new provider adapter
- [`docs/provider-onboarding.md`](docs/provider-onboarding.md) - provider onboarding contract, compatibility labels, neutrality rules
- [`docs/compatibility.md`](docs/compatibility.md) - provider compatibility matrix with evidence labels
- [`docs/opencode.md`](docs/opencode.md) - full guide: using Free Best Router with OpenCode (setup, troubleshooting, limitations)
- [`docs/demo.md`](docs/demo.md) - deterministic simulated fallback demo (`node scripts/demo.mjs`)
- [`docs/fallback-429.md`](docs/fallback-429.md) - what happens on HTTP 429 / 5xx / timeouts: fallback, cooldowns, `Retry-After`
- [`docs/anythingllm.md`](docs/anythingllm.md) - using the router with AnythingLLM's OpenAI (Generic) LLM provider
- [`docs/local-deep-research.md`](docs/local-deep-research.md) - using Local Deep Research's OpenAI-Compatible Endpoint provider (and the local-only caveat)
- [`docs/new-api.md`](docs/new-api.md) - adding the router as an upstream channel in New API
- [`SECURITY.md`](SECURITY.md) - vulnerability reporting, security model
- [`CONTRIBUTING.md`](CONTRIBUTING.md) - contribution workflow, dev setup, code style
- [`CHANGELOG.md`](CHANGELOG.md) - release history

## Examples

- [`examples/curl/`](examples/curl/) — raw `curl` requests
- [`examples/openai-python/`](examples/openai-python/) — Python `openai` SDK
- [`examples/javascript/`](examples/javascript/) — Node.js `openai` SDK
- [`examples/deepseek-harness/`](examples/deepseek-harness/) — DSH `settings.yaml` + `.env`
- [`examples/opencode/`](examples/opencode/) - OpenCode v2 custom provider config (full guide: [`docs/opencode.md`](docs/opencode.md))
- [`examples/cline/`](examples/cline/) — Cline OpenAI Compatible setup
- [`examples/aider/`](examples/aider/) — Aider environment variables and `.aider.conf.yml`

## Roadmap

**Implemented (v0.3.0)**
- Opt-in FreeAI provider (`providers/freeai.mjs`) with catalog `free: true` filter and `providers.freeai.baseUrl` override.
- Provider onboarding standard: onboarding guide, adapter template, compatibility matrix and limited static neutrality test.
- Setup examples for OpenCode, Cline and Aider.

**Implemented (v0.2.0)**
- Opt-in session pinning (`x-free-router-session`) so multi-turn sessions keep their prompt/KV cache warm.

**Implemented (v0.1.0)**
- All features in the Features section above.

**Planned**
- Persistent on-disk state (survive restarts without losing cooldowns)
- Per-provider HTTP proxy support (currently env-only)
- `gpt-oss`, `o3`, `o4` family detector
- Adaptive capability inference (bootstrap → observed)
- Optional Prometheus `/metrics` endpoint

**Ideas (not committed)**
- Hosted version (would be a separate product)
- Community provider registry
- Cost-aware routing across paid tiers
- A/B testing of ranking weights

## Contributing

We welcome provider adapters, ranking experiments, tests, and documentation. Start with [`CONTRIBUTING.md`](CONTRIBUTING.md). The easiest "good first contribution" is adding a known free model id to the `MISTRAL_FREE_IDS` / `GROQ_FREE_IDS` / `CEREBRAS_FREE_IDS` allowlist in `providers/`.

## Security

Free Best Router is designed to be safe to expose on a trusted local network. It does not validate the inbound `Authorization` header (it uses its own provider keys). If you bind it to a public address, add an authentication proxy in front. See [`SECURITY.md`](SECURITY.md).

## Related Projects

| Project | What it solves |
|---|---|
| [`universal-engineering-agent`](https://github.com/MajidAsghariTabrizi/universal-engineering-agent) | **Engineering-agent operating kernel.** The 9-stage loop any coding agent should perform: inspect → plan → implement → verify → classify → recover → test → generalize. UEA is the *stack* this router sits below. |
| DeepSeek Harness | The agent framework. This router is a drop-in OpenAI-compatible provider block for DSH. |

**UEA = engineering coordination.** **Free Best Router = model routing.** They are siblings.

## License

MIT — see [`LICENSE`](LICENSE).

## Acknowledgements

Inspired by every developer who has ever lost an afternoon to a free-model rate limit.

— Built by [Majid Asghari Tabrizi](https://github.com/MajidAsghariTabrizi)
