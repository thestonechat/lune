/**
 * The chat's client for the user's one conversation: the real server at `${APP_URL}/api/agent`, signed in with the
 * session token (a 401 re-logs in once and retries). Dev builds can switch to the in-memory mock (lib/agent/mock-transport.ts) from the scenario
 * panel; production never bundles it.
 */
import { AgentApiError, createAgentClient, type AgentClient, type AgentEvent, type Timeline } from '@lune/agent/client';
import { authHeaders, getAuth } from '@/lib/api/auth';
import { currentBackend } from '@/lib/api/backend';
import { APP_URL } from '@/lib/env';
import { send } from '@/lib/messaging';

/** `AgentClient` without the deprecated per-conversation calls. */
export interface ChatClient {
  send: AgentClient['send'];
  interrupt(): Promise<boolean>;
  open(): Promise<Timeline>;
  events(after: number, signal: AbortSignal): AsyncGenerator<AgentEvent>;
  transcribe: AgentClient['transcribe'];
  audio: AgentClient['audio'];
}

const server = createAgentClient({ baseUrl: APP_URL.replace(/\/$/, ''), headers: authHeaders });

/** An expired session the background could renew (false when locked or signed out). */
async function renewed(error: unknown): Promise<boolean> {
  return error instanceof AgentApiError && error.status === 401 && (await getAuth().refresh()) !== null;
}

async function authed<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!(await renewed(error))) throw error;
    return call();
  }
}

const real: ChatClient = {
  send: (request) => authed(() => server.send(request)),
  interrupt: () => authed(() => server.interrupt()),
  open: () => authed(() => server.open()),
  async *events(after, signal) {
    let cursor = after;
    let renewable = true;
    for (;;) {
      try {
        for await (const event of server.events(cursor, signal)) {
          cursor = event.seq;
          renewable = true;
          yield event;
        }
        return;
      } catch (error) {
        // One renewal per failure: a token that is rejected right after renewing won't get better.
        if (!renewable || !(await renewed(error))) throw error;
        renewable = false;
      }
    }
  },
  transcribe: (recording, durationMs) => authed(() => server.transcribe(recording, durationMs)),
  audio: (audioId) => authed(() => server.audio(audioId)),
};

async function active(): Promise<ChatClient> {
  if (import.meta.env.DEV && (await currentBackend()) === 'mock') return (await import('./mock-transport')).mockChatClient;
  return real;
}

/**
 * Nothing new is said to the agent from a locked wallet. The session token outlives a lock (the background keeps the
 * toolbar badge current with it), so the lock is checked here; it reads as an ended session ("Unlock Lune and try again").
 */
async function unlocked(): Promise<ChatClient> {
  if (!(await send({ type: 'vault.status' })).unlocked) throw new AgentApiError(401, 'unauthorized', 'Lune is locked');
  return active();
}

export const chatClient: ChatClient = {
  send: async (request) => (await unlocked()).send(request),
  interrupt: async () => (await active()).interrupt(),
  open: async () => (await active()).open(),
  async *events(after, signal) {
    yield* (await active()).events(after, signal);
  },
  transcribe: async (recording, durationMs) => (await unlocked()).transcribe(recording, durationMs),
  audio: async (audioId) => (await active()).audio(audioId),
};
