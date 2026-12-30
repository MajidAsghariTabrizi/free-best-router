# Use Free Best Router with AnythingLLM

[AnythingLLM](https://github.com/Mintplex-Labs/anything-llm) has an **OpenAI (Generic) LLM** provider for any OpenAI-compatible endpoint. Point it at Free Best Router so AnythingLLM chats and agents use one local `free-best` route with automatic fallback across the free-tier providers you configure.

> Status: checked against AnythingLLM's official *OpenAI (Generic) LLM* documentation (`https://docs.anythingllm.com/setup/llm-configuration/cloud/openai-generic`, 2026-12-30) and the router's tests. It was **not** exercised against a live AnythingLLM install in this change.

## 1. Start Free Best Router

```sh
git clone https://github.com/MajidAsghariTabrizi/free-best-router.git
cd free-best-router
npm ci
cp .env.example .env     # add a free provider key, or run Ollama / LM Studio locally
npm start
curl http://127.0.0.1:4098/health   # {"status":"ok","route":"free-best"}
```

## 2. Configure AnythingLLM

Open **Settings → LLM Preference**, choose **OpenAI (Generic)**:

| Field | Value |
|---|---|
| Base URL | `http://127.0.0.1:4098/v1` |
| API Key | any non-empty placeholder, e.g. `free-router-local` (the router does not validate inbound auth — see [`SECURITY.md`](../SECURITY.md)) |
| Selected Model | `free-best` (AnythingLLM fetches `GET /v1/models` from a base URL ending in `/v1`; the router returns this single model) |
| Model context window | a conservative cap, e.g. `32000`–`128000`; free models vary and the router fits candidates to the request context |
| Max Tokens | `1024` (AnythingLLM default; `0` omits the field) |

If the model list does not load, enter `free-best` manually in the text field and check the base URL. Send a short prompt in a new workspace before trying document chat or agents.

## 3. Docker caveat (AnythingLLM in a container)

If AnythingLLM runs in Docker, `127.0.0.1` inside the container is the container, not your host. Either:

- run AnythingLLM natively while testing, or
- use a host address such as `http://host.docker.internal:4098/v1` (Docker Desktop) and set `"host": "0.0.0.0"` under `server` in the router's `config.json` so the host port is reachable. **The router does not authenticate inbound requests** — bind it only on a trusted local machine/network (see [`SECURITY.md`](../SECURITY.md)).

## 4. If streaming misbehaves

AnythingLLM documents a setting to disable streaming for the Generic OpenAI provider if your endpoint streams incorrectly (`https://docs.anythingllm.com/configuration`). The router relays upstream SSE passthrough unchanged; its tests cover streaming, including pin/failover streams.

## 5. Notes and limitations

- **Verified:** the router exposes `GET /v1/models` with `free-best` and OpenAI-compatible `/v1/chat/completions` (89 offline tests; simulated end-to-end with OpenCode CLI 1.x and 2.x — see [`docs/opencode.md`](opencode.md)); AnythingLLM's Generic OpenAI field semantics come from its official docs.
- **Not verified here:** a live AnythingLLM run, AnythingLLM's model-discovery request against the router, and live provider inference. Test with a short prompt first.
- **Privacy:** AnythingLLM sends your prompt, chat history and attached context to the router, which forwards them to the free-tier providers configured in `.env`. Review each provider's data/training policy (README → Supported providers); FreeAI is labelled provider-dependent. Fallback can send the prompt to another configured provider.
- **Model naming:** on `free-best` the underlying free model changes per request. `x-free-router-model` in the router response shows which `provider/model` served it; `/diagnostics` lists provider health.
