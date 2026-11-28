/**
 * Ask Lune's client state: the composer draft and the connection. The conversation itself (one per user, never
 * ending) is the agent's `Timeline` (@lune/agent/client), folded in `useAgentChat` (src/hooks/use-agent-chat.ts)
 * from `open()` + `events()`; nothing here duplicates it.
 */
import { create } from "zustand";
import { resetMockConversation } from "@/lib/agent/mock-transport";

export type Connection = "idle" | "connecting" | "live" | "unreachable";

interface ChatState {
  draft: string;
  connection: Connection;
  /** Bumped to reopen the conversation (and its event stream). */
  attempt: number;
  setDraft: (draft: string) => void;
  setConnection: (connection: Connection) => void;
  reconnect: () => void;
  /** Drops the draft and starts the mock conversation over (dev scenarios, sign-out), then reopens. */
  clear: () => void;
}

export const useChatStore = create<ChatState>()((set) => ({
  draft: "",
  connection: "idle",
  attempt: 0,
  setDraft: (draft) => set({ draft }),
  setConnection: (connection) => set({ connection }),
  reconnect: () => set((s) => ({ attempt: s.attempt + 1, connection: "connecting" })),
  clear: () => {
    resetMockConversation();
    set((s) => ({ draft: "", attempt: s.attempt + 1, connection: "idle" }));
  },
}));
