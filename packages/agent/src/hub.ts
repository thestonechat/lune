/**
 * In-process shortcuts. The database is the source of truth for everything here; these only remove latency when
 * the writer and the reader happen to share a process (always in dev and the CLI, often on a warm server instance):
 * a new event wakes local stream readers at once instead of on their next poll, and a stop request aborts a local
 * run without waiting for its heartbeat. Kept on globalThis so separately bundled route handlers share one hub.
 */
interface Hub {
  listeners: Map<string, Set<() => void>>;
  runs: Map<string, AbortController>;
}

const globalForHub = globalThis as typeof globalThis & { luneAgentHub?: Hub };
const hub: Hub = (globalForHub.luneAgentHub ??= { listeners: new Map(), runs: new Map() });

/** Tells everyone watching this conversation in this process that its event log grew. */
export function notifyConversation(conversationId: string): void {
  for (const listener of hub.listeners.get(conversationId) ?? []) listener();
}

export interface ConversationWatch {
  /** Resolves when the log grew since the last call, after `timeoutMs`, or when `signal` aborts — whichever is first. */
  next(timeoutMs: number, signal: AbortSignal): Promise<void>;
  close(): void;
}

/** Watches a conversation's event log. A notification that lands between two `next` calls is remembered, not lost. */
export function watchConversation(conversationId: string): ConversationWatch {
  let grew = false;
  let wake: (() => void) | null = null;
  const listener = (): void => {
    grew = true;
    wake?.();
  };
  const listeners = hub.listeners.get(conversationId) ?? new Set<() => void>();
  hub.listeners.set(conversationId, listeners.add(listener));
  return {
    next(timeoutMs, signal) {
      return new Promise((resolve) => {
        const done = (): void => {
          clearTimeout(timer);
          signal.removeEventListener("abort", done);
          wake = null;
          grew = false;
          resolve();
        };
        const timer = setTimeout(done, timeoutMs);
        if (grew || signal.aborted) return done();
        wake = done;
        signal.addEventListener("abort", done, { once: true });
      });
    },
    close() {
      listeners.delete(listener);
      if (listeners.size === 0 && hub.listeners.get(conversationId) === listeners) hub.listeners.delete(conversationId);
    },
  };
}

/** Registers the run driven by this process; returns the unregister function. */
export function trackRun(runId: string, controller: AbortController): () => void {
  hub.runs.set(runId, controller);
  return () => {
    if (hub.runs.get(runId) === controller) hub.runs.delete(runId);
  };
}

/** Aborts the run if this process is driving it. */
export function abortLocalRun(runId: string): void {
  hub.runs.get(runId)?.abort();
}
