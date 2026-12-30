# Use Free Best Router with Aider

Start the router first (`npm start`; it listens on `http://127.0.0.1:4098/v1` by default — see the [README Quick start](../../README.md#quick-start-60-seconds)).

Aider's OpenAI-compatible client is selected with the `openai/` model prefix. Point its OpenAI base URL at the router and use the router's route ID, `free-best` ([README → `/v1/models`](../../README.md#endpoints)):

```sh
export OPENAI_API_BASE=http://127.0.0.1:4098/v1
export OPENAI_API_KEY=free-router-local   # any non-empty value; the router does not validate it
aider --model openai/free-best
```

On Windows PowerShell:

```powershell
$env:OPENAI_API_BASE = "http://127.0.0.1:4098/v1"
$env:OPENAI_API_KEY = "free-router-local"
aider --model openai/free-best
```

Or put the same settings in `.aider.conf.yml` (in your home directory or the repo root):

```yaml
openai-api-base: http://127.0.0.1:4098/v1
openai-api-key: free-router-local
model: openai/free-best
```

## Notes

- The router receives the route ID `free-best` and ranks free candidates with its routing score, which includes a tool-calling capability component ([README → Routing algorithm](../../README.md#routing-algorithm)).
- **Privacy:** Aider sends your prompt and the repository context it attaches to the router, which forwards them to the free-tier providers configured in the router's `.env`. Review each provider's data/training policy ([README → Supported providers](../../README.md#supported-providers)) before using it on private code.
- Free-tier inference can be slow on a cold model; if Aider times out, raise the client timeout as suggested in [README → Troubleshooting](../../README.md#troubleshooting).
- The README's [Response headers table](../../README.md#response-headers-every-completion) documents `Retry-After` and `x-free-router-next-eligible` on 502/429 responses.
- These instructions follow Aider's documented OpenAI-compatible setup (`https://aider.chat/docs/llms/openai-compat.html`) and `.aider.conf.yml` option names (`openai-api-base`, `openai-api-key`; see `https://aider.chat/docs/config/aider_conf.html` and the CLI options list `https://aider.chat/docs/config/options.html`), all checked 2026-12-30. They were not exercised against a live Aider install in this change.
