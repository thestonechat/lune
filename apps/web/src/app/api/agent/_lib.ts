/** Shared by the agent route handlers. */
import { type AgentDeps, defaultDeps, driveConversation, ensureConversation, ensureDemoUser } from "@lune/agent";
import { after } from "next/server";
import { walletFor } from "@/server/agent-wallet";
import { route } from "@/server/http";
import { requireSession } from "@/server/session";

/**
 * WALLET SEAM. What an agent run of this conversation works with, whether a request starts it or the event stream
 * rescues it: the agent's tools on the real wallet (chain + database, @/server/agent-wallet). `defaultDeps` alone
 * carries the mock wallet.
 */
export function agentDeps(conversationId: string): AgentDeps {
  return { ...defaultDeps, wallet: walletFor(conversationId) };
}

/**
 * AUTH SEAM. Every agent route learns who the user is here and nowhere else: the bearer session.
 * DEV ONLY: under `next dev`, a request without a token acts as the demo user, so the chat (and the CLI) work before
 * onboarding. Any other environment (production, preview, test) answers 401.
 */
export async function authenticate(request: Request): Promise<string> {
  if (process.env.NODE_ENV === "development" && !request.headers.has("authorization")) return ensureDemoUser();
  return (await requireSession(request)).userId;
}

/** The caller's one conversation, opened the first time it is needed. */
export async function ownChat(request: Request): Promise<string> {
  return ensureConversation(await authenticate(request));
}

/** The agent at work on the conversation. A no-op when a run is already being driven; picks up a run whose driver died. */
const driving = (conversationId: string): Promise<void> =>
  driveConversation(conversationId, agentDeps(conversationId)).catch((error: unknown) => console.error("agent run failed", error));

/** Keeps the agent working on the conversation after the response has gone out (`after` = waitUntil on Vercel). */
export function keepDriving(conversationId: string): void {
  after(() => driving(conversationId));
}

/**
 * The same for a response that is a stream. `after` runs a callback once the response has ended, and a stream ends
 * when its client leaves: so the work starts now, and `after` only keeps it alive past the response.
 */
export function driveBesideStream(conversationId: string): void {
  after(driving(conversationId));
}

/**
 * For routes that answer with something other than JSON (an event stream, a recording): works out `find` under the
 * shared error handling, and gives back what it found, or the error response to return as it is.
 */
export async function resolved<Value>(request: Request, find: () => Promise<Value>): Promise<{ value: Value } | Response> {
  const found: { value: Value }[] = [];
  const failure = await route(async () => void found.push({ value: await find() }))(request, { params: Promise.resolve({}) });
  return found[0] ?? failure;
}
