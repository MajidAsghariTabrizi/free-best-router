import { OpenAICompatibleAdapter } from './openai-compatible.mjs';

// Stick to the documented Auto routes. The rest of the catalog changes with
// capacity and can include specialized models that cannot serve general chat.
const AUTO_ROUTES = new Set(['auto/coding:free', 'auto/chat:free', 'auto/reasoning:free']);

export class FreeAIAdapter extends OpenAICompatibleAdapter {
  constructor({ key, baseUrl = 'https://www.freeai.com/api/v1', proxyUrl = null } = {}) {
    super({
      id: 'freeai',
      displayName: 'FreeAI',
      baseUrl,
      key, proxyUrl,
      freeMatcher: (model) => model.free === true && AUTO_ROUTES.has(model.id),
      dataPolicy: { promptRetention: 'provider-dependent', trainingUsage: 'provider-dependent', thirdPartyProvider: true },
      defaultContextInput: 128000, defaultContextOutput: 16000,
    });
  }

  async discoverModels() {
    const models = await super.discoverModels();
    // All three routes accept function tools, which the router cannot infer
    // from their IDs. Use the neutral capability prior, not a quality claim.
    return models.filter((model) => model.free).map((model) => ({
      ...model, capabilities: { tools: 0.5 },
    }));
  }
}
