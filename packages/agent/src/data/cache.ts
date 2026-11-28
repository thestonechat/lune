/**
 * Per-process TTL cache with in-flight dedupe: parallel tool calls for the same key share one request.
 * Best-effort on serverless (each instance has its own), which is all a 30–60s price cache needs.
 */
export function cached<Value>(ttlMs: number, load: (key: string) => Promise<Value>): (key: string) => Promise<Value> {
  const entries = new Map<string, { expires: number; value: Promise<Value> }>();
  return (key) => {
    const hit = entries.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = load(key);
    entries.set(key, { expires: Date.now() + ttlMs, value });
    value.catch(() => {
      if (entries.get(key)?.value === value) entries.delete(key);
    });
    return value;
  };
}
