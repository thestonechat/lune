/**
 * Verifies every external service in .env without printing secrets.
 *   bun run check-env
 */
import { aiConfig, OPENROUTER_CHAT_URL } from "../src/ai";
import { keypairFromJson } from "../src/solana/keys";

const env = process.env;
type Result = { ok: boolean; detail: string };

async function rpc(url: string, method: string, params: unknown[] = []) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return (await res.json()) as { result?: any; error?: { message: string } };
}

const checks: Record<string, () => Promise<Result>> = {
  async solana() {
    if (!env.SOLANA_RPC_URL) return { ok: false, detail: "SOLANA_RPC_URL missing" };
    const genesis = await rpc(env.SOLANA_RPC_URL, "getGenesisHash");
    const isDevnet = genesis.result === "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
    return { ok: isDevnet, detail: isDevnet ? `devnet via ${new URL(env.SOLANA_RPC_URL).host}` : "not devnet" };
  },

  async tusd() {
    if (!env.TUSD_MINT || !env.SOLANA_RPC_URL) return { ok: false, detail: "TUSD_MINT missing" };
    const info = await rpc(env.SOLANA_RPC_URL, "getTokenSupply", [env.TUSD_MINT]);
    return info.result
      ? { ok: true, detail: `supply ${info.result.value.uiAmountString} tUSD` }
      : { ok: false, detail: info.error?.message ?? "mint not found" };
  },

  async serverKeys() {
    if (!env.SOLANA_RPC_URL || !env.FEE_PAYER_SECRET_KEY) return { ok: false, detail: "FEE_PAYER_SECRET_KEY missing" };
    const feePayer = keypairFromJson(env.FEE_PAYER_SECRET_KEY).publicKey.toBase58();
    const sol = ((await rpc(env.SOLANA_RPC_URL, "getBalance", [feePayer])).result?.value ?? 0) / 1e9;
    const sealing = Buffer.from(env.AI_KEY_ENCRYPTION_KEY ?? "", "base64").length === 32;
    return {
      ok: sol > 0.05 && sealing,
      detail: `fee payer ${feePayer} has ${sol} SOL; AI_KEY_ENCRYPTION_KEY ${sealing ? "ok" : "missing or not 32 bytes"}`,
    };
  },

  async supabase() {
    const url = env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const service = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) return { ok: false, detail: "URL / anon / service key missing" };
    const ping = async (key: string) =>
      (await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })).status;
    const [a, s] = await Promise.all([ping(anon), ping(service)]);
    return { ok: a === 200 && s === 200, detail: `anon key ${a}, service key ${s}` };
  },

  async openrouter() {
    if (!env.OPENROUTER_API_KEY) return { ok: false, detail: "OPENROUTER_API_KEY missing" };
    const auth = { authorization: `Bearer ${env.OPENROUTER_API_KEY}` };
    const key = await fetch("https://openrouter.ai/api/v1/key", { headers: auth });
    if (key.status !== 200) return { ok: false, detail: `key rejected (${key.status})` };
    const { data: keyInfo } = (await key.json()) as { data: { limit: number | null; usage: number } };

    const { data: models } = (await (await fetch("https://openrouter.ai/api/v1/models")).json()) as {
      data: { id: string }[];
    };
    const claude = models.map((m) => m.id).filter((id) => /^anthropic\/claude-(sonnet|opus|haiku)/.test(id));
    const model = env.AI_MODEL;
    const modelNote = model
      ? claude.includes(model) || models.some((m) => m.id === model)
        ? `AI_MODEL=${model} ✓`
        : `AI_MODEL=${model} NOT FOUND`
      : `AI_MODEL unset — Claude options: ${claude.slice(0, 8).join(", ")}`;
    const credit = keyInfo.limit == null ? "no limit" : `$${(keyInfo.limit - keyInfo.usage).toFixed(2)} left`;
    return { ok: !model || modelNote.endsWith("✓"), detail: `key valid (${credit}); ${modelNote}` };
  },

  async providers() {
    const { model, providers, provider } = aiConfig(env);
    if (!providers.length) return { ok: true, detail: "AI_PROVIDERS unset — OpenRouter picks any provider" };
    const auth = { authorization: `Bearer ${env.OPENROUTER_API_KEY}` };
    const { data } = (await (await fetch(`https://openrouter.ai/api/v1/models/${model}/endpoints`, { headers: auth })).json()) as {
      data: { endpoints: { tag: string; status: number; supported_parameters?: string[] }[] };
    };
    const byTag = new Map(data.endpoints.map((e) => [e.tag, e]));
    const problems = providers.flatMap((tag) => {
      const e = byTag.get(tag);
      if (!e) return [`${tag} not offered`];
      if (e.status < 0) return [`${tag} degraded`];
      if (!e.supported_parameters?.includes("tools")) return [`${tag} no tool calling`];
      return [];
    });

    const res = await fetch(OPENROUTER_CHAT_URL, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ model, provider, max_tokens: 5, messages: [{ role: "user", content: "Say ok" }] }),
    });
    const body = (await res.json()) as { provider?: string; error?: { message: string } };
    const served = body.provider ? `served by ${body.provider}` : `call failed: ${body.error?.message}`;
    return { ok: !problems.length && !!body.provider, detail: `${providers.join(" → ")}; ${problems.join(", ") || "all live"}; ${served}` };
  },

  async app() {
    const url = env.NEXT_PUBLIC_APP_URL;
    return url ? { ok: true, detail: url } : { ok: false, detail: "NEXT_PUBLIC_APP_URL missing" };
  },
};

for (const [name, check] of Object.entries(checks)) {
  const r = await check().catch((e: Error): Result => ({ ok: false, detail: e.message }));
  console.log(`${r.ok ? "✅" : "❌"} ${name.padEnd(11)} ${r.detail}`);
}
