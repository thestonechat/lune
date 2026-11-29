"use client";

import { applyEvent, emptyTimeline, type AgentEvent } from "@lune/agent/client";
import type { VoiceTransport } from "@lune/ui/chat";
import { useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { agentTransport } from "@/lib/agent/transport";
import { chatQueries, queryKeys } from "@/lib/queries";
import { useChatStore } from "@/stores/chat-store";

/** Everything a run's tools may have changed. */
const afterRun: QueryKey[] = [queryKeys.wallet.all, queryKeys.activity.all, queryKeys.allowance.all, queryKeys.approvals.all, queryKeys.rules.all];

/** What a live event means for cached server state. */
function touchedBy(event: AgentEvent): QueryKey[] {
  if (event.type === "approval_required") return [queryKeys.approvals.all];
  // A tool may have changed state without a widget saying so.
  if (event.type === "run_finished") return afterRun;
  if (event.type !== "widget") return [];
  switch (event.widget.type) {
    case "tx_result":
      return [queryKeys.wallet.all, queryKeys.activity.all, queryKeys.allowance.all];
    case "approval_request":
      return [queryKeys.approvals.all];
    case "rule":
      return [queryKeys.rules.all, queryKeys.approvals.all];
    default:
      return [];
  }
}

const invalidate = (qc: QueryClient, event: AgentEvent) => {
  for (const queryKey of touchedBy(event)) void qc.invalidateQueries({ queryKey });
};

const timelineKey = chatQueries.timeline().queryKey;

type Voice = Parameters<VoiceTransport["send"]>[1];

/** Sends go out one after another, so messages arrive in the order they were sent. */
let sending: Promise<unknown> = Promise.resolve();

/** Posts a message after the ones before it; rejects when it couldn't be stored. */
function post(text: string, voice?: Voice): Promise<void> {
  const sent = sending.then(() => agentTransport().send({ text, voice, clientRequestId: crypto.randomUUID() }));
  sending = sent.catch(() => undefined);
  return sent.then(() => {
    // It answered again: bring the event stream back too.
    const { connection, reconnect } = useChatStore.getState();
    if (connection === "unreachable") reconnect();
  });
}

const voice: VoiceTransport = {
  transcribe: (clip) => agentTransport().transcribe(clip.blob, clip.durationMs),
  send: post,
};

/**
 * The only chat API the UI uses. The user has one conversation that never ends: `open()` hydrates it, then live
 * `events()` fold into the package's `Timeline` with `applyEvent`. The timeline lives in the query cache, which is
 * saved across launches: the screen opens on the conversation as last shown while `open()` brings the current one.
 * Effects pause while the screen is hidden; showing it again reopens.
 */
export function useAgentChat() {
  const qc = useQueryClient();
  const connection = useChatStore((s) => s.connection);
  const attempt = useChatStore((s) => s.attempt);
  const { data: timeline = emptyTimeline } = useQuery(chatQueries.timeline());

  useEffect(() => {
    const controller = new AbortController();
    const { setConnection } = useChatStore.getState();
    const client = agentTransport();
    void (async () => {
      try {
        const opened = await client.open();
        if (controller.signal.aborted) return;
        const seen = qc.getQueryData<typeof opened>(timelineKey)?.cursor;
        qc.setQueryData(timelineKey, opened);
        // Events landed while the screen was hidden or closed: what they changed was never refreshed here.
        if (seen !== undefined && seen !== opened.cursor) for (const queryKey of afterRun) void qc.invalidateQueries({ queryKey });
        setConnection("live");
        for await (const event of client.events(opened.cursor, controller.signal)) {
          qc.setQueryData(timelineKey, (current = emptyTimeline) => applyEvent(current, event));
          invalidate(qc, event);
        }
      } catch {
        if (!controller.signal.aborted) setConnection("unreachable");
      }
    })();
    return () => controller.abort();
  }, [qc, attempt]);

  const send = useCallback((text: string) => {
    post(text).catch(() => {
      const { draft, setConnection, setDraft } = useChatStore.getState();
      setConnection("unreachable");
      // Give the words back so nothing typed is lost.
      if (!draft.trim()) setDraft(text);
    });
  }, []);

  const stop = useCallback(() => {
    void agentTransport()
      .interrupt()
      .catch(() => useChatStore.getState().setConnection("unreachable"));
  }, []);

  const last = timeline.items.at(-1);
  /** A run is going, or the newest message is waiting for one to start. */
  const busy = timeline.activeRunId !== null || (last?.kind === "user" && !last.delivered);

  return { timeline, busy, connection, send, stop, voice, retry: useChatStore.getState().reconnect };
}
