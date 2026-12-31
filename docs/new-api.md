# Use Free Best Router as an upstream channel in New API

[New API](https://github.com/QuantumNous/new-api) is a self-hosted AI gateway that relays
OpenAI-compatible requests to upstream channels. You can add Free Best Router as an upstream
channel so New API clients keep using New API keys while the router picks and fails over across your
free-tier providers.

> Status: checked against New API's `README.md`, `constant/channel.go`,
> `model/channel.go` and `relay/common/relay_utils.go` on 2026-12-31, and against the router's tests.
> It was **not** exercised against a live New API install.

## 1. Start the router

```sh
git clone https://github.com/MajidAsghariTabrizi/free-best-router.git
cd free-best-router
npm ci
cp .env.example .env     # add a free provider key, or run Ollama / LM Studio locally
npm start
curl http://127.0.0.1:4098/health   # {"status":"ok","route":"free-best"}
```

## 2. Add the channel in New API

In New API's console, create a channel:

| Field | Value |
|---|---|
| Type | **OpenAI** (or a custom OpenAI-compatible channel type that accepts a base URL) |
| Base URL | `http://127.0.0.1:4098` — **no `/v1` suffix** (see below) |
| Key | any non-empty placeholder, e.g. `free-router-local` (the router does not validate inbound auth — see [`SECURITY.md`](../SECURITY.md)) |
| Models | `free-best` |
| Group | whichever group your clients use |

Why no `/v1`: New API's OpenAI adaptor builds the upstream URL as `base URL + "/v1/chat/completions"`
(`GetFullRequestURL` in `relay/common/relay_utils.go`), and New API's own default OpenAI base URL is
`https://api.openai.com` without `/v1`. A base URL ending in `/v1` would produce `/v1/v1/...`.

Then create a New API token and set your client to:

- Base URL: `http://<new-api-host>:3000/v1` (New API's own address)
- API key: your New API token
- Model: `free-best`

## 3. Docker and networking

If New API runs in Docker and the router runs on the host, use
`http://host.docker.internal:4098` (Docker Desktop) and set `"host": "0.0.0.0"` under `server` in the
router's `config.json`. **The router has no inbound authentication** — bind it only on a trusted
machine/network and keep the port behind a firewall. Do not expose port 4098 to the public internet.

## 4. What is preserved and what is not

- **Preserved:** New API's own keys, groups, quotas, logging and model mapping are enforced in front
  of the router. The router still applies its free-only policy (`freeOnly: true`,
  `paidFallback: false`) when choosing among your configured free providers.
- **Not guaranteed:** New API may retry requests, apply its own model mapping or billing rules, and
  may not forward the router's `x-free-router-model` response header to clients. Check New API's
  logs (or query `/diagnostics` on the router) to see which `provider/model` served a request.
- **Latency and failures:** the router answers 502/429 with `Retry-After` and/or
  `x-free-router-next-eligible` when it can determine them. New API's own retry policy is separate;
  avoid stacking aggressive client retries on top.
- **Free-tier quota is still yours:** the router does not provide quota. Each upstream provider's
  limits and data policies apply, and fallback can send the same prompt to another configured
  provider.
- **Not live-verified:** send a short test request through a New API token before routing real
  traffic.
