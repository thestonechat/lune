/**
 * THE swap point for Ask Lune: the chat talks to `agentTransport()` only. A user has one conversation that never
 * ends, so nothing here takes a conversation id.
 *   real → `createAgentClient()` against the same-origin routes in src/app/api/agent/**, with this device's session.
 *   mock → src/lib/agent/mock-transport.ts, scripted demo runs against the in-browser mock wallet.
 *
 * Selection follows the app-wide data source (lib/source.ts), so the chat never mixes with the other side's data.
 * There is no silent fallback: an unreachable agent shows as an error in the chat.
 */
import { type AgentClient, type AgentEvent, createAgentClient, type Timeline } from "@lune/agent/client";
import { authHeaders } from "../session";
import { dataSource } from "../source";
import { mockTransport } from "./mock-transport";

export interface AgentTransport {
  send: AgentClient["send"];
  interrupt(): Promise<boolean>;
  open(): Promise<Timeline>;
  events(after: number, signal: AbortSignal): AsyncGenerator<AgentEvent>;
  transcribe: AgentClient["transcribe"];
  audio: AgentClient["audio"];
}

const client = createAgentClient({ headers: authHeaders });

const real: AgentTransport = {
  send: (request) => client.send(request),
  interrupt: () => client.interrupt(),
  open: () => client.open(),
  events: (after, signal) => client.events(after, signal),
  transcribe: (recording, durationMs) => client.transcribe(recording, durationMs),
  audio: (audioId) => client.audio(audioId),
};

export const agentTransport = (): AgentTransport => (dataSource() === "mock" ? mockTransport : real);
