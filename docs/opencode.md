# Using Free Best Router with OpenCode

[OpenCode](https://opencode.ai) accepts custom OpenAI-compatible providers. With a local
Free Best Router running, OpenCode can keep one route (`free-best`) and let the router discover
free models across the providers you configured, rank them, and fail over on rate limits or
errors.

The minimal config lives in [`examples/opencode/README.md`](../examples/opencode/README.md).
This page is the longer guide: setup, verification, troubleshooting, privacy and limitations.

## 1. Start Free Best Router

Requirements: Node.js 22 or newer (CI runs Node 22 and 24).

```sh
git clone https://github.com/MajidAsghariTabrizi/free-best-router.git
cd free-best-router
git checkout v0.3.0            # or a later reviewed release/tag
npm ci
cp .env.example .env            # optional: add free provider keys (OPENROUTER_API_KEY, GROQ_API_KEY, ...)
npm start
```

The router listens on `http://127.0.0.1:4098` by default (`server.port` in `config.json`,
override with `FREE_ROUTER_PORT`). Wait for readiness before pointing OpenCode at it:

```sh
curl http://127.0.0.1:4098/health
# {"status":"ok","route":"free-best"}
```

FreeAI is opt-in and disabled by default (`providers.freeai.enabled: false`); see the README
"Supported providers" section and [`docs/compatibility.md`](compatibility.md) before enabling it.
No provider key is needed for local Ollama/LM Studio endpoints (auto-discovered on ports
11434/1234/8080/8081) — but you need at least one configured provider that can serve requests.

## 2. Configure OpenCode

Add a custom provider to your project `opencode.json` or to `~/.config/opencode/opencode.json`
(keeping your existing providers and default model). The shape follows OpenCode's custom
provider documentation (`https://opencode.ai/docs/providers/#custom`, checked 2026-12-30):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "free-best-router": {
      "name": "Free Best Router",
      "env": ["FREE_ROUTER_API_KEY"],
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "http://127.0.0.1:4098/v1"
      },
      "models": {
        "free-best": {
          "name": "Free Best Router"
        }
      }
    }
  }
}
```

Set a placeholder credential in the environment of the OpenCode server, for example
`FREE_ROUTER_API_KEY=free-router-local`. OpenCode sends it as a bearer token; the router does
not validate the inbound token ([README → Security](../README.md#security)).

Optionally add a client-side context cap to the model entry:
`"limit": { "context": 128000 }` — adjust to your needs; actual capacity depends on the free
model that serves the request (the router's [routing section](../README.md#routing-algorithm)
describes context-fit scoring).

### OpenCode CLI 1.x (`npm opencode-ai`) configuration — verified 2026-12-30

The npm `opencode-ai` CLI 1.19.6 uses the **v1 config shape** (`provider.<id>` with `npm` /
`options`) rather than the v2 `providers.<id>` shape above. This block was verified end to end
on 2026-12-30 against Free Best Router with a local simulated provider (see the status table below):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "free-best-router": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "Free Best Router",
      "options": {
        "baseURL": "http://127.0.0.1:4098/v1",
        "apiKey": "free-router-local"
      },
      "models": {
        "free-best": { "name": "Free Best Router" }
      }
    }
  }
}
```

With this config, `opencode models` lists `free-best-router/free-best`, and
`opencode run "..." --model free-best-router/free-best` sends Chat Completions requests with
`stream: true` through the router (OpenCode's follow-up turn also included tool definitions;
the simulated provider answered with plain text, so no tool was executed).
If you use the v2 desktop/CLI app, use the `providers.<id>` block at the top of this section instead.

## 3. Select the model and verify

Apply the config with `/reload` (OpenCode config docs: `https://opencode.ai/docs/config/`) or
restart OpenCode. Open `/models` and choose **Free Best Router** (`free-best-router/free-best`).
Send a short prompt.

To confirm which provider/model actually served a request, inspect the
`x-free-router-model` response header (router README → "Response headers") or run:

```sh
curl http://127.0.0.1:4098/diagnostics
```

`/diagnostics` lists the current winner, ranked candidates, provider/model health and counters.

## 4. What works and what does not (as of 2026-12-30)

| Area | Status |
|---|---|
| Configuration shape | v2 (`providers.<id>`, `package`, `settings.baseURL`, `env`, `models`) verified end to end with OpenCode v2 CLI 2.4.3 and follows OpenCode's published custom-provider docs; **CLI 1.19.6 (`opencode-ai`) v1 shape (`provider.<id>`, `npm`, `options`) also verified end to end** |
| OpenCode CLI 1.19.6 (`npm opencode-ai`, v1 config shape) → router → simulated provider | **Verified 2026-12-30** (simulated upstream; not in CI): `opencode models` listed `free-best-router/free-best`; `opencode run ... --model free-best-router/free-best` returned the provider answer (`MOCK-OPENCODE-OK`); router `/diagnostics` showed provider `freeai` HEALTHY; upstream received `POST /v1/chat/completions` with `stream: true` and the router's `Authorization: Bearer` |
| OpenCode v2 CLI 2.4.3 (v2 config shape: `providers.<id>` + `package` + `settings.baseURL` + `env`) → router → simulated provider | **Verified 2026-12-30** (simulated upstream; not in CI): `opencode models --standalone` listed `free-best-router/free-best`; `opencode run --standalone --model free-best-router/free-best --auto "..."` returned `MOCK-OPENCODE2-OK`; router diagnostics HEALTHY; upstream received 2× `POST /v1/chat/completions` (`stream: true`; follow-up request included `tools`) with the router's `Authorization: Bearer` |
| Chat Completions + streaming (`stream: true`) | **Verified in the CLI run above** (simulated SSE upstream through the router) and router tests cover SSE passthrough; live provider streaming not measured |
| Tool calls | OpenCode's follow-up request included `tools`; the simulated upstream answered plain text so **no tool was actually executed**. Router requires tool-calling capability for tool-bearing requests and passes tool definitions through; live tool-call execution is not verified here |
| File creation / code-editing task in a disposable workspace | Not verified (would require a real tool-calling model) |
| Session pinning | Only if the client sends `x-free-router-session`; OpenCode does not send it by default (a proxy/plugin can add it). Pins expire after 30 minutes idle |
| Fallback / HTTP 429 recovery | Real router behavior (mocked/http tests): failed attempts cool down and the next healthy candidate is tried (up to 4 attempts by default); the CLI run used a single healthy simulated route, so client-visible 429 failover was not exercised |

If something fails, the router side is the first thing to check: open
`http://127.0.0.1:4098/diagnostics` (or `curl -H 'Accept: text/plain' http://127.0.0.1:4098/diagnostics`)
and look at `providerHealth` and the candidate list.

## 5. Troubleshooting

| Symptom | Likely cause / action |
|---|---|
| OpenCode shows no `free-best-router` model | Config not reloaded (`/reload` or restart), invalid JSON, or a version without custom-provider support; verify the `providers` block and the OpenCode version docs |
| Request fails immediately / connection refused | Router not running or a different port; check `GET http://127.0.0.1:4098/health` and `server.port` / `FREE_ROUTER_PORT` |
| `401`/`403` from the router | The router normally ignores inbound auth; a proxy or config change is in front of it — check logs |
| Router returns `429`/`502` with `Retry-After` | Every eligible free candidate is cooling down or unavailable; wait for `Retry-After` (headers are set conditionally) or add another free provider key. See README → Troubleshooting |
| First response is slow | Free-tier cold-start/inference queuing can take seconds; README suggests client timeouts of 120s+. The router's per-attempt timeout is `routing.fallback.attemptTimeoutMs` (45s default) |
| Every request hits the same weak model | Ranking includes measured reliability and capability priors; check `routing.strategy.explorationRate` and `/diagnostics`. Session pinning may hold a model for a session if a client sends the header |
| `EADDRINUSE` on start | Another process on port 4098; set `FREE_ROUTER_PORT=4099` |

## 6. Limitations and privacy

- **Not a live benchmark.** The CLI verification above used a simulated upstream (no real
  inference). The router's provider compatibility labels are evidence-based (`Documented` /
  `Mock-tested` / ... — see [`docs/compatibility.md`](compatibility.md)); FreeAI is `Mock-tested`
  and no live provider inference numbers are claimed.
- **Free-only policy:** `routing.policy.freeOnly: true` and `paidFallback: false` by default;
  routes that are not free are excluded.
- **Privacy:** whatever OpenCode sends (prompts, code context, tool output) is forwarded by the
  router to the upstream free-tier providers configured in `.env`. Review each provider's
  data/training policy (README → Supported providers); FreeAI's policy is labelled
  `provider-dependent`. Fallback can send the prompt to another configured provider.
- **Localhost security model:** the router does not authenticate inbound requests. Bind it to
  `127.0.0.1` or a trusted network; see [`SECURITY.md`](../SECURITY.md).
- OpenCode internals change quickly; if its config format differs in your version, check
  `https://opencode.ai/docs/providers/` and open an issue with the version and error output.
