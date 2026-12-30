// providers/_template.mjs — starting point for a new OpenAI-compatible provider.
//
// Copy this file to providers/<name>.mjs, then:
//   1. Rename the class and replace every TODO.
//   2. Export it from providers/index.mjs.
//   3. Wire it in src/index.mjs. Discuss with the maintainer whether the provider
//      should be opt-in (gated on config.providers.<name>.enabled === true, as
//      FreeAI is) — for example when it forwards prompts to third parties. If so,
//      add the gate and a test like test/freeai-optin.test.mjs showing a key alone
//      never enables it.
//   4. Add an entry to config.json and .env.example, a README table row, and
//      test/<name>.test.mjs. See docs/providers.md and docs/provider-onboarding.md.
import { OpenAICompatibleAdapter } from './openai-compatible.mjs';

// TODO: replace with the provider's explicitly free model IDs (or another
// explicit free signal documented by the provider). Never treat a missing
// price as "free". Exported so tests can add a positive allowlisted case.
export const EXAMPLE_FREE_IDS = new Set([
  // 'model-id-documented-as-free',
]);

export class ExampleAdapter extends OpenAICompatibleAdapter {
  constructor({ key, baseUrl = 'https://api.example.com/v1', proxyUrl = null } = {}) {
    super({
      id: 'example',                 // must match the config key and catalog ids
      displayName: 'Example',
      baseUrl, key, proxyUrl,
      // Conservative and null-safe: only explicitly free, allowlisted entries pass.
      freeMatcher: (model) => Boolean(model) && model.free === true && EXAMPLE_FREE_IDS.has(model.id),
      // Fill from the provider's own privacy page; link it in the README row.
      // Use "unknown" when the provider does not say.
      dataPolicy: { promptRetention: 'unknown', trainingUsage: 'unknown', thirdPartyProvider: true },
      defaultContextInput: 128000,
      defaultContextOutput: 8192,
    });
  }
}

// Optional: if the provider's catalog needs a capability prior the router
// cannot infer from model IDs, override discoverModels() and use a neutral
// value (0.5) — a prior is not a quality claim and must not be a ranking lever.
//
// export class ExampleAdapterWithPrior extends ExampleAdapter {
//   async discoverModels() {
//     const models = await super.discoverModels();
//     return models.filter((m) => m.free).map((m) => ({ ...m, capabilities: { tools: 0.5 } }));
//   }
// }
