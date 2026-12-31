# Changelog

All notable changes to Free Best Router will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.2] - 2026-12-31 - CLI subcommands, landing page, animated demo and client guides

### Added

- `free-best-router` CLI subcommands in `src/cli.mjs` (the package `bin` now points there): `demo` (deterministic offline fallback demo), `doctor` (Node, `config.json`, port, env-name and local-endpoint checks; prints env names/states only, never values), `start`, plus `--help` and `--version`. New `npm run demo` and `npm run doctor` scripts; `scripts/demo.mjs` is included in the npm tarball. (#19)
- OpenCode v2.4.3 verified end to end with the v2 `providers.<id>` config shape against the router and a simulated upstream (alongside the existing CLI 1.19.6 verification); `docs/opencode.md` updated. (#19)
- Public landing page at https://majidasgharitabrizi.github.io/free-best-router/ (`docs/index.html`, GitHub Pages from `main` `/docs`, `.nojekyll`, `sitemap.xml`, `robots.txt`): hero, quick start with copy buttons, how routing works, provider evidence, clients, docs, privacy and honest limits. (#20, #21)
- Animated terminal demo `docs/assets/demo.gif` rendered from the real `node scripts/demo.mjs` output by `scripts/render-demo-gif.py` (dev-only Pillow helper); README embeds it with the static SVG kept as fallback. (#20)
- Guides: AnythingLLM OpenAI (Generic) provider (`docs/anythingllm.md`), automatic fallback after HTTP 429/5xx/timeouts (`docs/fallback-429.md`), Local Deep Research (`docs/local-deep-research.md`) and New API (`docs/new-api.md`). (#20, #21)

## [0.3.1] - 2026-12-30 - Non-stream Content-Length fix, demo and OpenCode guide

### Fixed

- Non-stream responses now declare the `Content-Length` of the JSON body actually sent. The header was computed from the raw upstream text while the body was `JSON.stringify(parsed)`, so pretty-printed upstream JSON produced a truncated response for clients. Non-JSON upstream text is passed through unchanged. Two regression tests added. (#12)

### Added

- Deterministic offline fallback demo (`scripts/demo.mjs`, `docs/demo.md`, `docs/assets/demo.svg`) using the real engine and HTTP server with simulated providers. (#13)
- Full OpenCode integration guide (`docs/opencode.md`) and README conversion polish (at-a-glance summary, demo section, documentation navigation). (#13)

## [0.3.0] - 2026-12-30 - FreeAI provider, provider onboarding, client examples

### Added

- Opt-in FreeAI adapter for the `auto/coding:free`, `auto/chat:free` and `auto/reasoning:free` Auto routes. Requires both `providers.freeai.enabled: true` and `FREEAI_API_KEY`; ships disabled. Includes an optional `providers.freeai.baseUrl` override and a regression test locking the opt-in default. (#7, #8)
- Provider onboarding guide (`docs/provider-onboarding.md`), adapter template (`providers/_template.mjs`), compatibility matrix (`docs/compatibility.md`) and a limited static neutrality test (`test/provider-neutrality.test.mjs`: provider-ID scan, routing-config allowlist, template matcher cases). (#9)
- Coding client setup examples: OpenCode v2 custom provider config, Cline OpenAI Compatible provider and Aider configuration (`examples/opencode/`, `examples/cline/`, `examples/aider/`). (#10)

## [0.2.0] — 2026-12-19 — Session pinning

### Added

- Opt-in session pinning for multi-turn prompt-cache affinity: requests carrying `x-free-router-session` (1–128 chars, `[A-Za-z0-9._:-]`) are pinned to the concrete `provider/model` that last served them, honoured only while that model passes the normal free-only / health / cooldown filter. `x-free-router-pinned` reports whether the **final** attempt was served by the pin. (#5)
- Failure handling on a pinned model: exactly one retry on `5xx`/timeout, immediate fall-through on `429`, normal classification for everything else; a successful failover re-pins.
- `routing.sessionPins` configuration (`enabled`, `maxEntries` 10000, `idleTtlMs` 1800000) and counts-only `sessionPins` in `/diagnostics`. Pins are in memory only; session ids are never logged or persisted.

### Changed

- Requests carrying a session id never take the exploration pick, including on the first turn before a pin exists (turn-1 fix from the review on #5). Requests without the header are unchanged: no new response headers, no pins.

### Fixed

- `package.json` version now tracks the release tag (it still read `0.1.0` at v0.1.1).

## [0.1.1] — 2026-11-09 — Documentation trust release

### Changed

- Fixed the DeepSeek Harness integration link (previously pointed at bare github.com). (#1)
- Quick start now includes an optional `npm test` verification step. (#1)
- Live CI badge (Node 22/24) replaces the static tests badge. (#2)
- Startup-readiness note: first boot performs provider discovery + warm-up probes — poll `GET /health`. (#2)
- Quick start marked Windows-verified (first boot tested on Windows 11 / Node 22). (#2)

## [0.1.0] — 2026-XX-XX — Initial public release

The first stable, public, open-source release of Free Best Router.

### Added

- **OpenAI-compatible server** on `http://127.0.0.1:4098/v1` with:
  - `POST /v1/chat/completions` (streaming and non-streaming)
  - `GET /v1/models`
  - `GET /health`
  - `GET /diagnostics` (JSON or text dashboard)
  - `POST /_refresh` (force catalog refresh)
- **Multi-provider routing** across:
  - OpenRouter (`:free` models)
  - OpenCode / Zen (`-free` models; requires local install)
  - Groq Cloud (Llama 3.1/3.3 free tier)
  - Cerebras Inference (Llama / Qwen free tier)
  - Mistral La Plateforme (small / nemo / codestral-mamba)
  - DeepSeek (wired but excluded by free-only policy)
  - Local inference servers (Ollama, LM Studio, llama.cpp — auto-discovered on well-known ports)
- **Capability-aware ranking** with:
  - 7 weighted score components (capability, agentic quality, reliability, coding, context, tool, latency)
  - Wilson lower bound on success rate (95% confidence)
  - Bayesian shrinkage toward 0.5 prior for under-sampled candidates
  - Time-decay penalty on recent failure types
- **Health + cooldown** state machine:
  - 6 cooldown types (rate_limit, timeout, transport, server_error, finish_error, model_not_found, client_error)
  - Per-type exponential backoff base
  - Per-type cap (8 min for short bursts, 1 h for not-found / client-error)
  - Anti-correlated-burst reset (halve consecutive counter after cooldown expiry without fresh failure)
- **Smart exploration** at 5% rate (configurable) — probes under-sampled healthy candidates
- **Automatic fallback** up to 4 model attempts per request, bounded by per-attempt timeout
- **Bounded failure** — returns 502/429 + `Retry-After` + `next_eligible_model` when the pool is empty
- **DeepSeek Harness integration** — first-class OpenAI-compatible provider config documented
- **Per-provider HTTP proxy** support via `*_PROXY_URL` env vars
- **Self-hosted & privacy-first** — no telemetry, no central service, no remote logging
- **Modular provider tree** under `providers/` — adding a new OpenAI-compatible provider is one file
- **52 deterministic unit tests** covering: free-only filtering, multi-provider failover, capability inference, ranking, cooldown, exploration, recovery, server fail-fast, end-to-end success
- **GitHub Actions CI** (tests on push and PR)
- **Comprehensive documentation**: README, architecture, provider dev guide, security, contributing

### Known limitations

- **In-memory state only.** Cooldowns, success rates, and per-model stats are lost on restart. A `serialize()` / `deserialize()` is planned for v0.2.
- **No HTTP proxy for OpenRouter.** OpenRouter is reached directly; a proxy is only used by providers that need it.
- **No persistent on-disk catalog.** Each restart rediscovers from providers.
- **First-hit latency is real.** Free-tier inference queues; expect 5–30 s for the first call to a cold model.
- **Local install detection only for OpenCode.** Other local providers (Ollama, LM Studio) are auto-discovered on well-known ports but not on custom ports.

### Security

- First public release. No prior CVEs.
- See [`SECURITY.md`](SECURITY.md) for the threat model and hardening checklist.

[0.1.0]: https://github.com/MajidAsghariTabrizi/free-best-router/releases/tag/v0.1.0
