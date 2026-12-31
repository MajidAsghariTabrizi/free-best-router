# Use Free Best Router with Local Deep Research

[Local Deep Research](https://github.com/LearningCircuit/local-deep-research) (LDR) supports any
**OpenAI-Compatible Endpoint** as its LLM provider. Pointing that provider at Free Best Router gives
LDR's research steps one local `free-best` model id that fails over across the free-tier providers
you configure.

> Status: checked against LDR's `docs/faq.md`, `docs/env_configuration.md` and the
> `OpenAI-Compatible Endpoint` provider source on 2026-12-31, and against the router's offline tests.
> It was **not** exercised against a live LDR install.

## 1. Start the router

```sh
git clone https://github.com/MajidAsghariTabrizi/free-best-router.git
cd free-best-router
npm ci
cp .env.example .env     # add a free provider key, or run Ollama / LM Studio locally
npm start
curl http://127.0.0.1:4098/v1/models   # lists the single model "free-best"
```

## 2. Point LDR at the router

In LDR's web UI choose **OpenAI-Compatible Endpoint** as the provider, enter the endpoint URL and a
placeholder key, and select (or type) the model `free-best`.

For a server process started with environment variables (LDR reads `LDR_*` variables only from the
process environment, not from a `.env` file it loads itself):

```sh
export LDR_LLM_PROVIDER=openai_endpoint
export LDR_LLM_OPENAI_ENDPOINT_URL=http://127.0.0.1:4098/v1
export LDR_LLM_OPENAI_ENDPOINT_API_KEY=free-router-local
export LDR_LLM_MODEL=free-best
```

`LDR_LLM_OPENAI_ENDPOINT_API_KEY` can be any non-empty value: Free Best Router does not validate the
inbound key (see [`SECURITY.md`](../SECURITY.md)). LDR only needs the key to treat the endpoint as
configured. If the model list does not load, type `free-best` manually.

### LDR in Docker

`127.0.0.1` inside a container is the container, not your host. Either run LDR natively, or use
`http://host.docker.internal:4098/v1` (Docker Desktop) and set `"host": "0.0.0.0"` under `server`
in the router's `config.json`. **The router has no inbound authentication** — only do this on a
trusted machine/network and keep the port behind a firewall.

## 3. Read this before relying on LDR's local-only modes

LDR's documentation says locality is judged mainly by provider and endpoint address, and that a
local endpoint which relays to a hosted model is **not detected**. Because Free Best Router runs on
loopback and forwards prompts to the free-tier cloud providers in your `.env`, an LDR setup using
`127.0.0.1:4098` is **not offline** and does **not** satisfy a "local only" privacy expectation.
For offline or local-only research, point LDR directly at Ollama or another on-device model instead.

## 4. Notes and limits

- **What the router adds:** one endpoint and model id for LDR's many LLM calls, automatic fallback
  on HTTP 429/5xx/timeouts with cooldowns, and a free-only default policy (`paidFallback: false`).
- **What it does not add:** model quality changes, search-engine behaviour or citations. LDR's
  research strategy, benchmarks and search settings are unchanged.
- **No free-tier claim:** Free Best Router does not provide model quota. You need your own provider
  keys or local models, and each provider's limits and data policies apply.
- **Cold starts:** free-tier inference can take seconds; the router bounds each upstream attempt
  with `routing.fallback.attemptTimeoutMs` (default 45 s) and tries up to 4 candidates.
- **Model discovery:** the router answers `GET /v1/models` with `free-best`. LDR's
  OpenAI-Compatible Endpoint provider may also list models from the endpoint URL you enter.
- **Not live-verified:** run a one-iteration, two-question research query in LDR before long runs.
