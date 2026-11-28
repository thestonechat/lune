/**
 * OpenRouter model + provider routing, shared by the app and scripts.
 * AI_PROVIDERS is a comma-separated list of OpenRouter endpoint tags ("wafer/fp8,cerebras/fp16,…"),
 * tried in order. Requests never route to a provider outside that list.
 */
export const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";

export type ProviderRouting = { order: string[]; only: string[]; allow_fallbacks: true };

export function aiConfig(env: Record<string, string | undefined> = process.env) {
  const model = env.AI_MODEL;
  if (!model) throw new Error("AI_MODEL is not set");
  const providers = (env.AI_PROVIDERS ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const provider: ProviderRouting | undefined = providers.length
    ? { order: providers, only: providers, allow_fallbacks: true }
    : undefined;
  return { model, providers, provider };
}

/** Body fields to spread into every OpenRouter chat request. */
export function routingBody(env?: Record<string, string | undefined>) {
  const { model, provider } = aiConfig(env);
  return provider ? { model, provider } : { model };
}
