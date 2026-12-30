# Provider onboarding

Free Best Router is a self-hosted, OpenAI-compatible router for free-tier models. It discovers each provider's free catalog, ranks candidates on measured reliability and capability fit, and falls back automatically when a route is rate-limited, unavailable, or returns an unusable finish. This page explains how a provider integrates without weakening that contract.

## What Free Best Router offers a provider

- A small, auditable adapter in `providers/<name>.mjs` (usually ~30 lines on top of `OpenAICompatibleAdapter`).
- Mocked tests that lock free-only filtering, exact upstream model IDs, and request/response behavior.
- A row in `docs/compatibility.md` (linked from the README) recording the verification label, enablement, ownership and evidence for the adapter.
- Optional provider-maintained adapter: the provider keeps `providers/<name>.mjs` current and the maintainer still reviews every change. Ownership is recorded in `docs/compatibility.md` as the expected maintainer of the file (a project record).
- An optional explicit opt-in gate pattern, used by FreeAI today, so an unrelated environment key never enables that adapter. Whether a new provider should be opt-in is agreed case by case with the maintainer — FreeAI is currently the only opt-in adapter; the other credential-based adapters are enabled by their key, and Local is auto-discovered without a credential.

## What Free Best Router asks of a provider

- A **genuinely free tier** that a developer can use without a payment method: a free account/key is fine; a trial credit that expires is not "free inference".
- Documented base URL, authentication, model IDs, rate limits, quota reset semantics, and error codes (especially 429 and 503).
- A public privacy page that says whether prompts are retained and whether upstream providers may train on them.
- A minimum notice before changing model IDs, the free-tier signal, or context defaults that an adapter encodes.
- Compatibility with the free-only promise: do not require a paid model to make the integration work.
- Never post live credentials or tokens in public issues, PRs or logs; use synthetic placeholders in tests and sanitized evidence for live checks.

## What Free Best Router never offers

- Paid placement, default-route status, or a ranking boost for sponsorship, marketing, or a commercial relationship.
- Provider-specific boosts in the routing engine or default-route placement for a provider. The README documents provider-neutral ranking on capability, measured reliability, latency and context fit.
- Extra telemetry or "phone home" analytics calls: per the README the router does not phone home. This does not change what upstream inference providers inherently see when they serve a request (the prompts and responses sent to them, as described in their own privacy policies).
- Hidden behavior or marketing claims that are not reproducible from the code.

## Compatibility labels

Labels follow objective criteria; the same criteria are used in the provider matrix (`docs/compatibility.md`) and the maintainer's private tracking.

| Label | Criteria |
|---|---|
| **Documented** | First-party provider docs show a compatible OpenAI-style interface; no adapter-specific mocked or live test is recorded in this repository. |
| **Mock-tested** | Adapter-specific automated tests use mocked HTTP responses on a pinned ref; no live credential test is recorded. |
| **Live-tested** | Maintainer ran at least one synthetic live request with a real free credential on a pinned ref, recording the date, observed model IDs, and the result. |
| **Recently verified** | The latest live check and catalog check both passed and are dated within the last 30 days. |
| **Degraded** | The latest live/catalog check **failed** with recorded evidence (HTTP errors, required free IDs missing, persistent rate limits). Never used for evidence that is merely old. |
| **Unverified** | No verified compatibility evidence yet (default for new or incomplete records). |

**Precedence:** Degraded (latest check failed) overrides older passing evidence. Stale passing evidence (older than 30 days) drops back to the last supported label — Live-tested or Mock-tested — until it is re-checked; only a recorded failure makes a row Degraded.

**Enablement is separate from verification:** "disabled by default" / opt-in is shown in the Auth / opt-in column, not as a compatibility label. For example FreeAI ships disabled (`providers.freeai.enabled: false`) and its verification label is **Mock-tested**.

A label describes verification evidence, not quality. A provider cannot buy a better label, and a label never changes routing scores. In the current matrix (`docs/compatibility.md`), only the FreeAI adapter meets the **Mock-tested** criteria; the other adapters are **Unverified** — each row records a documentation URL for later checks and states that no adapter-specific test is recorded.

## Free-status verification

In the OpenAI-compatible adapters, `freeMatcher(model)` is where the adapter declares which catalog entries are free (the engine then applies its free-only filter to that flag and the router policy). Keep it conservative:

- A model with no explicit free signal is **excluded**.
- Prefer a strict allowlist over prefix matching when a catalog mixes paid and free models.
- Never treat "price missing" as "free".
- Paid models must be rejected even if the provider's catalog marks them prominently.

Test both directions: a known free ID returns `true`, a paid or unknown ID returns `false`, and a malformed catalog yields zero free models without throwing.

## Data policy and privacy fields

For new adapters, set `dataPolicy` from the provider's own privacy documentation and link that source in the README row. (Values currently in older adapters are recorded adapter declarations, not re-verified by this guide.)

```js
dataPolicy: { promptRetention: "provider-dependent", trainingUsage: "provider-dependent", thirdPartyProvider: true }
```

If prompts may be used for training or are retained by upstream providers, say so in the adapter, the README table, and `.env.example`. When unsure, use `"unknown"` — never guess in the provider's favor.

## Adapter contract (summary)

Full guide: [`docs/providers.md`](providers.md). Minimal OpenAI-compatible shape:

```js
import { OpenAICompatibleAdapter } from './openai-compatible.mjs';

const EXAMPLE_FREE_IDS = new Set(['model-id-documented-as-free']);

export class ExampleAdapter extends OpenAICompatibleAdapter {
  constructor({ key, baseUrl = 'https://api.example.com/v1', proxyUrl = null } = {}) {
    super({
      id: 'example',
      displayName: 'Example',
      baseUrl, key, proxyUrl,
      // Null-safe and conservative: only explicitly free, allowlisted entries pass.
      freeMatcher: (model) => Boolean(model) && model.free === true && EXAMPLE_FREE_IDS.has(model.id),
      dataPolicy: { promptRetention: 'unknown', trainingUsage: 'unknown', thirdPartyProvider: true },
      defaultContextInput: 128000, defaultContextOutput: 8192,
    });
  }
}
```

Use `providers/_template.mjs` as a starting point. Wire it in `providers/index.mjs`, `src/index.mjs`, `config.json`, `.env.example`, the README table, and a `test/<name>.test.mjs`. FreeAI is the current opt-in reference (and the only opt-in adapter today): it is constructed only inside `config.providers?.freeai?.enabled === true` (`src/index.mjs`). Agree with the maintainer whether a new provider should be opt-in (for example when it forwards prompts to third parties that may train on them); if so, gate construction the same way and add a regression test that a key alone never enables it (see `test/freeai-optin.test.mjs`). Existing non-opt-in adapters stay as they are unless a separate maintainer decision changes them.

## Required test cases

1. `configured()` is false without a key and true with one; if the adapter is opt-in, a test proves a key alone does not enable it (`test/freeai-optin.test.mjs` is the reference).
2. `freeMatcher` accepts each documented free ID and rejects paid IDs, unknown IDs, and malformed entries.
3. `discoverModels()` parses the provider's real catalog shape; a malformed/HTML response yields zero free models without crashing.
4. `execute()` sends the exact upstream model ID to `POST {baseUrl}/chat/completions` with the bearer token; response passes through unchanged.
5. `baseUrl` can be overridden through constructor/config like the other adapters.
6. Only if the provider is opt-in: a test proves that a key alone never enables it, including inspection of the `src/index.mjs` gate and its single construction site (see `test/freeai-optin.test.mjs`).
7. For non-standard APIs: 401/403/404/429/5xx mapping and timeout behavior covered by adapter-level or engine fallback tests.

## Onboarding checklist

- [ ] Adapter in `providers/<name>.mjs` extending `OpenAICompatibleAdapter` or implementing the full contract.
- [ ] Conservative `freeMatcher` with explicit free evidence.
- [ ] `dataPolicy` filled from the provider's privacy page and linked in the README row.
- [ ] Exported from `providers/index.mjs` and wired in `src/index.mjs` (behind an opt-in gate when the maintainer agrees the provider should be opt-in, as FreeAI is).
- [ ] `config.json` entry (disabled by default when opt-in), `.env.example` variable.
- [ ] `test/<name>.test.mjs` covering the cases above.
- [ ] README provider table row with free-tier and privacy notes; `CHANGELOG.md` entry.
- [ ] Neutrality test still passes (`test/provider-neutrality.test.mjs`): no provider IDs in `src/engine.mjs`, `src/server.mjs`, or `src/pins.mjs`.
- [ ] `npm test` passes locally.

## Maintenance responsibilities

- **Provider-maintained adapter:** provider keeps its adapter and tests in sync and opens a PR for changes; the maintainer reviews and merges.
- **Community-maintained adapter:** maintainer or contributor updates it; provider is notified when an assumption breaks.
- **Breaking changes:** model ID changes, free-tier signal changes, auth/base URL changes, or new paid models in the catalog must be noted in a PR/issue so the matrix label can be updated.
- **Review turnaround:** best effort, normally within a few business days; no SLA is promised for a community project.

## Compatibility verification process

1. Documentation review against first-party docs (no claims copied from third-party summaries).
2. Mocked adapter tests on the PR head.
3. Optional live check with a free credential on a pinned commit; record the date and observed IDs.
4. Label update in `docs/compatibility.md`; re-verify after 30 days or after any adapter/provider change.
5. When a live/catalog check fails, downgrade to **Degraded** and link the evidence. When passing evidence is merely older than 30 days, drop back to the last still-supported label (Live-tested or Mock-tested) until re-checked — do not use Degraded without a recorded failure.

_Last updated: 2026-12-30._
