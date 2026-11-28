/**
 * Live approval updates over Supabase Realtime Broadcast, sent by the server (src/server/realtime.ts) to
 * `approval:<id>` (event `status`) and `user:<userId>` (event `approval`), both with `{ id, status }`.
 * Best effort: on only with real data and both public Supabase keys; otherwise the queries poll (lib/queries.ts).
 * The client is created once, on the first subscription, and its library is loaded only then.
 */
import { approvalStatusSchema } from "@lune/core/contracts";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { dataSource } from "./source";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const liveUpdates = () => !!url && !!anonKey && dataSource() === "real";

const changeSchema = z.object({ id: z.string(), status: approvalStatusSchema });
export type ApprovalChange = z.infer<typeof changeSchema>;
type Listener = (change: ApprovalChange) => void;

let client: Promise<SupabaseClient> | null = null;
const realtime = (supabaseUrl: string, key: string) =>
  (client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } }),
  ));

/** One channel per topic, shared by every listener on it. */
const topics = new Map<string, { listeners: Set<Listener>; channel: Promise<RealtimeChannel> }>();

/** Calls `onChange` for each `event` broadcast on `topic`; returns the unsubscribe. No-op while live updates are off. */
export function listenApprovals(topic: string, event: string, onChange: Listener): () => void {
  if (!url || !anonKey || !liveUpdates()) return () => {};
  const connect = () => realtime(url, anonKey);
  let entry = topics.get(topic);
  if (!entry) {
    const listeners = new Set<Listener>();
    const channel = connect().then((supabase) =>
      supabase
        .channel(topic)
        .on("broadcast", { event }, ({ payload }) => {
          const change = changeSchema.safeParse(payload);
          if (change.success) listeners.forEach((fn) => fn(change.data));
        })
        .subscribe(),
    );
    entry = { listeners, channel };
    topics.set(topic, entry);
  }
  const current = entry;
  current.listeners.add(onChange);
  return () => {
    current.listeners.delete(onChange);
    // Removed only once nobody re-subscribed meanwhile (React remounts subscribe again right away).
    void current.channel.then(async (channel) => {
      if (current.listeners.size || topics.get(topic) !== current) return;
      topics.delete(topic);
      await (await connect()).removeChannel(channel);
    });
  };
}
