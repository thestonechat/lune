/**
 * Live updates: Supabase Realtime Broadcast, sent from the server to unguessable topics (`approval:<id>`).
 * Best effort — clients also poll, so a missed or unconfigured broadcast only costs a few seconds.
 */
export async function broadcast(topic: string, event: string, payload: Record<string, unknown>): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  await fetch(`${url}/realtime/v1/api/broadcast`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ topic, event, payload }] }),
    signal: AbortSignal.timeout(2000),
  }).catch((error: unknown) => console.warn(`Broadcast to ${topic} failed`, error));
}
