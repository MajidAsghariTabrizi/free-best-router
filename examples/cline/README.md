# Use Free Best Router in Cline

Start the router first (`npm start`; it listens on `http://127.0.0.1:4098/v1` by default — see the [README Quick start](../../README.md#quick-start-60-seconds)).

## VS Code extension (Cline)

1. Open Cline settings and choose **API Provider: OpenAI Compatible**.
2. Set **Base URL** to `http://127.0.0.1:4098/v1`.
3. Set **API Key** to any non-empty value, for example `free-router-local`. The router does not validate the inbound bearer token ([README → Security](../../README.md#security)); it uses its own provider keys from `.env`.
4. Set **Model ID** to `free-best`.
5. Save and send a short prompt.

Cline's OpenAI Compatible provider uses an OpenAI Chat Completions endpoint. The router's free-model selection, filtering and fallback behavior for tool-bearing requests are described in the [README](../../README.md#routing-algorithm).

## Notes

- The router must be reachable from the machine running Cline. Keep it on `127.0.0.1`; see [`SECURITY.md`](../../SECURITY.md) before exposing it on a network.
- Free-tier inference can be slow on a cold model. If Cline times out, raise the client timeout as suggested in [README → Troubleshooting](../../README.md#troubleshooting).
- The `x-free-router-model` response header reports which `provider/model` served the request ([README → Response headers](../../README.md#response-headers-every-completion)); `GET http://127.0.0.1:4098/diagnostics` shows current rankings and provider health.
- **Privacy:** Cline sends your prompt and any attached code/context to the router, which forwards them to the free-tier providers configured in the router's `.env`. Review each provider's data/training policy ([README → Supported providers](../../README.md#supported-providers)) before using private code.
- These fields follow Cline's OpenAI Compatible provider documentation (`https://docs.cline.bot/provider-config/openai-compatible`, checked 2026-12-30); they were not exercised against a live Cline install in this change.
