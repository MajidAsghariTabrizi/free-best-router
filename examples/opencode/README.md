# Use Free Best Router in OpenCode

Start the router first (`npm start`; it listens on `http://127.0.0.1:4098/v1` by default — see the [README Quick start](../../README.md#quick-start-60-seconds)), then register it as a custom OpenAI-compatible provider.

## OpenCode v2 configuration

Add this provider to your project `opencode.json` or to the user config at `~/.config/opencode/opencode.json`, keeping your existing providers and default model. The shape follows the custom-provider example in OpenCode's provider documentation (`https://opencode.ai/docs/providers/#custom`, read 2026-12-30): `providers.<id>` with `package`, `settings.baseURL`, `env`, and `models`.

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

Per OpenCode's provider documentation, the `env` list names the environment variables that provide the credential (sent as a bearer token), and the custom provider entry is keyed under `providers.<id>`. The router does not validate the inbound bearer token ([README → Security](../../README.md#security)), so any non-empty placeholder works, for example `FREE_ROUTER_API_KEY=free-router-local` in the environment of the OpenCode server.

If you need a client-side context cap, add an optional `"limit": { "context": <tokens> }` to the `free-best` model entry (model `limit` fields are documented in the same OpenCode provider docs; quoted above as `https://opencode.ai/docs/providers/#models`, checked 2026-12-30). Actual capacity depends on which free model serves the request; the [README routing section](../../README.md#routing-algorithm) describes how context fit is scored.

### OpenCode CLI 1.x (`npm opencode-ai`)

The npm `opencode-ai` CLI 1.19.6 uses the v1 config shape (`provider.<id>` with `npm` and
`options`). This alternative block was verified end to end on 2026-12-30 with the router and a
simulated upstream (see [`docs/opencode.md`](../../docs/opencode.md)):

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

## Check that it works

Apply the config with `/reload` or restart OpenCode (OpenCode's config docs: `https://opencode.ai/docs/config/`), open `/models`, and look for `free-best-router/free-best`. Send a short prompt. The `x-free-router-model` response header reports which `provider/model` served the completion ([README → Response headers](../../README.md#response-headers-every-completion)).

This configuration was not exercised against a live OpenCode install in this change.

## Notes

- The router exposes a single route ID, `free-best`; per-provider model choice is the router's job. `GET http://127.0.0.1:4098/diagnostics` shows the current ranking and provider health ([README → Diagnostics](../../README.md#diagnostics)).
- **Privacy:** OpenCode sends your prompt and any context it attaches to the router, which forwards them to the free-tier providers configured in the router's `.env`. Review each provider's data/training policy ([README → Supported providers](../../README.md#supported-providers)) before using private code.
- **Session pinning (opt-in):** if a client sends `x-free-router-session`, the router pins the concrete model that last succeeded while it remains healthy; a successful failover re-pins, and idle pins expire after `routing.sessionPins.idleTtlMs` (default 30 minutes) — see [README → Session pinning](../../README.md#session-pinning-opt-in).
