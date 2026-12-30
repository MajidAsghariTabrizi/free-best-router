# Provider compatibility matrix

This matrix records what verification evidence exists today for each provider adapter in this repository. A label describes **verification evidence, not model quality**, and never changes routing scores. Criteria are defined in [`docs/provider-onboarding.md`](provider-onboarding.md#compatibility-labels).

- **Documented** — first-party provider docs show a compatible OpenAI-style interface; no adapter-specific mocked or live test is recorded in this repository.
- **Mock-tested** — adapter-specific automated tests use mocked HTTP responses on a pinned ref; no live credential test is recorded.
- **Live-tested** — maintainer ran at least one synthetic live request with a real free credential on a pinned ref, recording the date, observed model IDs and result.
- **Recently verified** — the latest live check and catalog check both passed and are dated within the last 30 days.
- **Degraded** — the latest live/catalog check failed with recorded evidence (HTTP errors, required free IDs missing, persistent rate limits). Never used for evidence that is merely old.
- **Unverified** — no verified compatibility evidence recorded yet (default for new or incomplete rows).

**Precedence:** Degraded (latest check failed) overrides older passing evidence. Stale passing evidence (older than 30 days) drops back to the last supported label — Live-tested or Mock-tested — until re-checked; only a recorded failure makes a row Degraded.

**Enablement is not a verification label.** Opt-in / disabled-by-default appears in the Auth / opt-in column (example: FreeAI ships disabled and is **Mock-tested**).

`Row date` is the date this row was compiled from repository files — an **inventory date, not a verification date**. Rows marked **Unverified** carry a documentation URL for a future check and state what is recorded; they were not individually re-verified for this matrix.

| Provider | Adapter file (source of adapter values) | Adapter ownership | Auth / opt-in | Free signal | Adapter context defaults (in/out) | `dataPolicy` in adapter | Compatibility label | Row date (UTC) | Evidence / coverage recorded |
|---|---|---|---|---|---|---|---|---|---|
| OpenRouter | `providers/openrouter.mjs` | Maintainer | `OPENROUTER_API_KEY` | pricing `prompt=0` and `completion=0` | 128k / 8k | `provider-dependent` / `provider-dependent` / third-party `true` | **Unverified** | 2026-12-30 (inventory) | docs URL recorded for a future check: https://openrouter.ai/docs; values quoted from `providers/openrouter.mjs`; adapter-specific test: none recorded here |
| OpenCode / Zen | `providers/opencode.mjs` | Maintainer | `OPENCODE_ZEN_API_KEY` + local OpenCode install on `127.0.0.1:4097` | `OPENCODE_FREE_IDS` allowlist or `-free` model IDs | 200k / 32k | retained / unknown / third-party `true` | **Unverified** | 2026-12-30 (inventory) | docs URL recorded: https://opencode.ai/docs/zen/; values quoted from `providers/opencode.mjs`; adapter-specific test: none recorded here |
| Groq | `providers/groq.mjs` | Maintainer | `GROQ_API_KEY` | allowlist `GROQ_FREE_IDS` or catalog `meta.tier === "free"` | 128k / 8k | retained / disallowed / third-party `true` | **Unverified** | 2026-12-30 (inventory) | docs URL recorded: https://console.groq.com/docs; values quoted from `providers/groq.mjs`; adapter-specific test: none recorded here |
| Cerebras | `providers/cerebras.mjs` | Maintainer | `CEREBRAS_API_KEY` | allowlist `CEREBRAS_FREE_IDS` or catalog `meta.tier === "free"` | 128k / 8k | retained / disallowed / third-party `true` | **Unverified** | 2026-12-30 (inventory) | docs URL recorded: https://inference-docs.cerebras.ai/; values quoted from `providers/cerebras.mjs`; adapter-specific test: none recorded here |
| Mistral | `providers/mistral.mjs` | Maintainer | `MISTRAL_API_KEY` | allowlist `MISTRAL_FREE_IDS` or catalog `meta.tier === "free"` | 32k / 8k | retained / unknown / third-party `false` | **Unverified** | 2026-12-30 (inventory) | docs URL recorded: https://docs.mistral.ai/; values quoted from `providers/mistral.mjs`; adapter-specific test: none recorded here |
| **FreeAI** | `providers/freeai.mjs` | Community-contributed (fab-keak, FreeAI), maintainer-reviewed | `FREEAI_API_KEY` **and** `providers.freeai.enabled === true` (ships `false`) | catalog `free === true` **and** ID in `{auto/coding:free, auto/chat:free, auto/reasoning:free}` | 128k / 16k | `provider-dependent` / `provider-dependent` / third-party `true` | **Mock-tested** | 2026-12-30 (inventory) | `test/freeai.test.mjs`, `test/freeai-optin.test.mjs` (mocked HTTP) at `074bcad`; values quoted from `providers/freeai.mjs`. **No live request recorded.** Earlier vendor-doc cross-checks are in the PR #7/#8 review history and were not re-run for this matrix. |
| DeepSeek | `providers/deepseek.mjs` | Maintainer | `DEEPSEEK_API_KEY` (paid) | none — models marked not free and excluded by `routing.policy.freeOnly: true` | 128k / 8k | retained / unknown / third-party `false` | **Unverified** (excluded by free-only policy) | 2026-12-30 (inventory) | docs URL recorded: https://api-docs.deepseek.com/; values quoted from `providers/deepseek.mjs` |
| Local (Ollama / LM Studio / llama.cpp) | `providers/local.mjs` | Maintainer | none; auto-discovered on `127.0.0.1:11434`, `:1234`, `:8080`, `:8081` (`src/index.mjs` probe list) | every discovered model is marked `free: true` | per-model 32768 / 4096 (no adapter default) | none / none / third-party `false` | **Unverified** | 2026-12-30 (inventory) | docs URLs recorded: https://ollama.com/blog/openai-compatibility, https://lmstudio.ai/docs/app/api/endpoints/openai; values from `providers/local.mjs` and `src/index.mjs`; adapter-specific test: none recorded here |

## Notes

- **Source of values:** the auth, free-signal, context and `dataPolicy` cells quote the named adapter file's code (`providers/<name>.mjs`), with two exceptions: the Local probe list comes from `src/index.mjs`, and the Local row's context is per-model adapter data with no fixed default. These are recorded adapter declarations, not independently re-verified provider facts.
- **Context defaults:** the adapter values are fallbacks used when a provider catalog does not report limits; they are not a claim about the provider's maximum context.
- **Ownership:** "Adapter ownership" records the expected maintainer of the adapter file (a project record, not a legal verification). Every change, from any owner, still goes through maintainer review.
- **Unverified rows:** the five cloud adapters above, DeepSeek and Local have no adapter-specific mocked or live test recorded here; the existing test suite exercises the engine with in-memory mock adapters (`test/multi-provider.test.mjs`), which does not establish any named adapter's HTTP behavior. They are labelled Unverified until someone reviews their first-party docs and records evidence (see the process below).
- **FreeAI:** the only row with adapter-specific mocked tests on the pinned ref; it ships disabled and is **Mock-tested**. The underlying model behind an Auto route can change between requests; a session pin holds the route, not the underlying model.
- A provider maintainer who wants a stronger label can provide a free test credential or a live-check report; never post live credentials in public issues, PRs or logs. See [`docs/provider-onboarding.md`](provider-onboarding.md#compatibility-verification-process).

_Rows compiled: 2026-12-30 (inventory). Not a verification date._
