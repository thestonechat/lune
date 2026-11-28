/**
 * OpenRouter model + provider routing, shared by the app and scripts.
 * AI_PROVIDERS is a comma-separated list of OpenRouter endpoint tags ("wafer/fp8,cerebras/fp16,…"),
 * tried in order. Requests never route to a provider outside that list.
 */
export const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";

export type ProviderRouting = { order: string[]; only: string[]; allow_fallbacks: true };

type Env = Record<string, string | undefined>;

/** "a,b" → providers tried in that order, and only those. */
function routing(list: string | undefined) {
  const providers = (list ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const provider: ProviderRouting | undefined = providers.length
    ? { order: providers, only: providers, allow_fallbacks: true }
    : undefined;
  return { providers, provider };
}

export function aiConfig(env: Env = process.env) {
  const model = env.AI_MODEL;
  if (!model) throw new Error("AI_MODEL is not set");
  return { model, ...routing(env.AI_PROVIDERS) };
}

/** Body fields to spread into every OpenRouter chat request. */
export function routingBody(env?: Env) {
  const { model, provider } = aiConfig(env);
  return provider ? { model, provider } : { model };
}

/**
 * Contact-name suggestions (select-to-save) want the lowest latency, not the chat model's endpoints. Defaults: the
 * fastest endpoints that named every test case right, measured from a laptop on Nov 28 2026 (p50 ≈ 280 ms end to end).
 * NAME_SUGGEST_MODEL / NAME_SUGGEST_PROVIDERS override them; the default providers only apply to the default model.
 */
const NAME_SUGGEST_MODEL = "qwen/qwen3.8-27b";
const NAME_SUGGEST_PROVIDERS = "modelrun/fp4,wafer/fp8";

export function nameSuggestBody(env: Env = process.env) {
  const model = env.NAME_SUGGEST_MODEL || NAME_SUGGEST_MODEL;
  const { provider } = routing(env.NAME_SUGGEST_PROVIDERS ?? (model === NAME_SUGGEST_MODEL ? NAME_SUGGEST_PROVIDERS : ""));
  return provider ? { model, provider } : { model };
}
