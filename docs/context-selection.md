# What breaks if I change how the router reads a session ID?

`parseSessionId` in [`src/pins.mjs`](../src/pins.mjs) is the only function that turns the
`x-free-router-session` request header into a session id. Three places depend on its contract today
(the imports sit at `src/server.mjs:9` and `test/session-pins.test.mjs:9`):

| Kind | Location | Why it matters |
|---|---|---|
| definition | `src/pins.mjs:12` | `export function parseSessionId (raw)` — the rule for what a valid id is: 1–128 chars of `[A-Za-z0-9._:-]` |
| caller | `src/server.mjs:190` | reads `req.headers["x-free-router-session"]` and passes it in; `sessionPins.enabled === false` skips the call |
| test | `test/session-pins.test.mjs:187` | the input contract: `null` for too long, `a,b` and `undefined`; trim and the 128-char clamp (lines 187–191) |

## How the list was produced

It was not assembled by hand. [DSH Workbench Context](https://github.com/MajidAsghariTabrizi/dsh-workbench-context)
v0.1.0 — a read-only, budget-bounded static-analysis plugin for DeepSeek Harness — was asked one
question about a checkout of this repository, with this exact request shape:

```json
{"anchor":"src/server.mjs","symbol":"parseSessionId","intent":"change","maxFiles":4,"maxBytes":4000}
```

It returned, in rank order:

```text
definition | src/pins.mjs               | function parseSessionId (exported)
test       | test/session-pins.test.mjs | imports parseSessionId from src/pins.mjs and uses it at line 187
caller     | src/server.mjs             | imports parseSessionId from src/pins.mjs and uses it at line 190
```

3 files, 859 excerpt bytes, `partial: false` — identical at 8 files / 8,000 bytes, so the budget was not the constraint here.

## What this is not

- **Not code in this repository, and not a CI step.** Nothing outside `docs/` changed for this note.
- **Not a call graph.** The plugin proposes a reading list; it does not prove impact. It resolves
  imports, re-exports and same-name decoys, but a caller it cannot resolve is a miss — the field
  notes below record such misses on other public repositories.
- **Not a replacement for the tests.** Run `npm test` before and after your change.

The plugin was not installed, imported or executed by this repository. The public source of this
repository was read-only text to it, and the result above comes from the plugin's own probe, not
from any integration inside this repo.

## Reproduce

```sh
git clone https://github.com/MajidAsghariTabrizi/dsh-workbench-context.git
cd dsh-workbench-context
node scripts/demo.mjs        # the plugin's own example: app/checkout.js · canOrder
```

For this repository, point the plugin at a local checkout of `free-best-router` and ask with the
request shape above; the field notes' "How to reproduce" section has the pinned-revision recipe.
To use it inside DSH instead of from a clone, follow the documented install walkthrough:
<https://github.com/MajidAsghariTabrizi/dsh-workbench-context/blob/main/docs/install.md>.

Probe revision `05ca857` (unchanged on v0.1.0) against this repository at `7c97219` (v0.2.0); the
three line numbers above were re-checked against that commit and have not moved.
Published case study: [field notes — "Positive case — free-best-router"](https://github.com/MajidAsghariTabrizi/dsh-workbench-context/blob/main/docs/field-notes.md#positive-case--free-best-router).
