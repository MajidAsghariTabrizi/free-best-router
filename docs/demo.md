# Deterministic fallback demo (simulated providers)

`scripts/demo.mjs` shows the fallback path end to end **without network access, API keys or
real providers**. It starts the real routing engine (`src/engine.mjs`) and the real HTTP server
(`src/server.mjs`) in-process, with two in-memory adapter fakes:

- `simflaky/flaky:free` has the higher capability prior, so it is ranked first; on its first
  call it answers **HTTP 429** (simulated rate limit). The router records a rate-limit failure
  and puts that route on cooldown.
- `simsteady/steady:free` answers **HTTP 200**; the router falls back to it in the same request.

The client sends one request to `POST /v1/chat/completions` with `model: "free-best"` and keeps
the same endpoint and model; the response header `x-free-router-model` reports the route that
actually served it.

```sh
node scripts/demo.mjs          # from a clone
# after installing the package:  free-best-router demo
```

Output (rendered into `docs/assets/demo.svg` by `scripts/render-demo-svg.py`):

```text
Free Best Router — fallback demo (SIMULATED providers; offline; no API keys)
Real engine + HTTP server; adapters are in-memory fakes. Not live provider performance.

1. Eligible free models (discover → free-only filter → rank):
   - simflaky/flaky:free  free=true
   - simsteady/steady:free  free=true

2. POST /v1/chat/completions  (model: free-best)
   attempt 1: simflaky/flaky:free -> HTTP 429 (simulated rate limit; route will cool down)
   attempt 2: simsteady/steady:free -> HTTP 200 (finish_reason: stop)

3. Router responded HTTP 200 (client kept the same endpoint and model)
   x-free-router-model: simsteady/steady:free
   x-free-router-route: free-best
   content: OK from simsteady

4. Route health after the request:
   - simflaky/flaky:free: cooldown, cooldown 60s
   - simsteady/steady:free: healthy

Demo complete. This is a deterministic simulation of the fallback path, not a live benchmark.
```

## What is real and what is simulated

| Part | Real or simulated |
|---|---|
| Routing engine (`FreeRouter`: ranking, free filter, cooldowns, fallback, headers) | **Real** code from `src/` |
| HTTP server (`createRouterServer`, `POST /v1/chat/completions`) | **Real** code from `src/` |
| Provider discovery/ranking inputs | Two in-memory adapters, **simulated** |
| HTTP responses (429 then 200) | **Simulated** in-process — no network calls |
| Latency, throughput, model quality | **Not measured**; not a live benchmark |

For real providers, start the router with `npm start` and configure provider keys in `.env`;
see the [README Quick start](../README.md#quick-start-60-seconds). Live provider tests are not
claimed — see [`docs/compatibility.md`](compatibility.md) for what is verified per adapter.
