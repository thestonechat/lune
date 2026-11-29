/**
 * Everything the runtime reads and writes in Postgres. State lives only here, so any server instance can pick a
 * conversation up: `agent_messages` is the model transcript, `agent_events` the client-facing log (and the queue
 * of user messages waiting for the run loop), `agent_runs` carries the driver lease and the interrupt flag.
 */
import { type Approval, approvalSchema } from "@lune/core/contracts";
import { agentAudio, agentEvents, agentMessages, agentRuns, conversations, db, users } from "@lune/db";
import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type AgentEvent, type AgentEventBody, agentEventBodySchema, type MessageContext, messageContextSchema, type MessageVoice, type RunEndStatus } from "./events";
import type { Usage } from "./model";
import { type JsonObject, storable, storableText } from "./json";
import { type ToolCall, toolCallSchema, type TranscriptMessage } from "./transcript";

/** A driver that has not checked in for 15 seconds is considered dead and its run may be taken over. */
const leaseExpiry = sql`now() - interval '15 seconds'`;
/** Safety net only: compaction keeps the live transcript far below this. */
const TRANSCRIPT_ROWS = 400;
const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: unknown): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    if ("code" in current && current.code === UNIQUE_VIOLATION) return true;
  }
  return false;
}

const toIso = (timestamp: string): string => new Date(timestamp).toISOString();

/** User messages in the event log that the run loop has not yet handed to the model, oldest first. */
const waitingMessages = (conversationId: string) => sql`
  select e.seq, e.payload->>'text' as text, e.payload->'context' as context, e.payload->'rule' as rule from agent_events e
  where e.conversation_id = ${conversationId} and e.type = 'user_message'
    and e.seq > (select coalesce(max(m.event_seq), 0) from agent_messages m where m.conversation_id = ${conversationId})
  order by e.seq`;

// ── Conversations ───────────────────────────────────────────────────────────

/**
 * The user's one conversation, created the first time it is needed. The partial unique index on `main` makes two
 * first requests at once land in the same row.
 */
export async function ensureConversation(userId: string): Promise<string> {
  const [row] = await db
    .insert(conversations)
    .values({ userId, channel: "chat", main: true })
    .onConflictDoUpdate({ target: conversations.userId, targetWhere: sql`main`, set: { lastActiveAt: sql`now()` } })
    .returning({ id: conversations.id });
  if (!row) throw new Error("could not open the user's conversation");
  return row.id;
}

// ── Events ──────────────────────────────────────────────────────────────────

export interface NewEvent {
  runId: string | null;
  body: AgentEventBody;
  clientRequestId?: string;
}

/**
 * Appends events with the next sequence numbers of the conversation. `max + 1` under the primary key makes seq
 * gapless and ordered by commit, so a reader at cursor N can never miss a row; a concurrent writer simply
 * collides on the key and retries.
 * Text in an event comes from pages, feeds and the model: it is made storable first (`storable`), so one stray
 * character cannot fail the write and, with it, the run. What is returned is what was stored.
 */
export async function appendEvents(conversationId: string, given: readonly NewEvent[]): Promise<AgentEvent[]> {
  if (given.length === 0) return [];
  const events = given.map((event) => ({ ...event, body: storable(event.body) }));
  for (let attempt = 1; ; attempt++) {
    try {
      const rows = await db
        .insert(agentEvents)
        .values(
          events.map(({ runId, body: { type, ...payload }, clientRequestId }, index) => ({
            conversationId,
            seq: sql<number>`(select coalesce(max(seq), 0) from agent_events where conversation_id = ${conversationId}) + ${sql.raw(String(index + 1))}`,
            runId,
            type,
            payload,
            clientRequestId,
          })),
        )
        .returning({ seq: agentEvents.seq, createdAt: agentEvents.createdAt });
      return events.map(({ runId, body }, index) => {
        const row = rows[index];
        if (!row) throw new Error("agent_events insert returned fewer rows than it was given");
        return { ...body, seq: row.seq, runId, at: toIso(row.createdAt) };
      });
    } catch (error) {
      if (!isUniqueViolation(error) || attempt === 8) throw error;
    }
  }
}

/**
 * The user's message enters the event log, stamped with the run in flight (if any) so clients can tell a queued
 * message from one that starts a run. A retry with the same `clientRequestId` returns the first event.
 */
export async function appendUserMessage(
  conversationId: string,
  message: { text: string; context: MessageContext | null; voice: MessageVoice | null; rule?: string },
  clientRequestId: string | null,
): Promise<{ seq: number; duplicate: boolean }> {
  const existing = async (): Promise<number | undefined> => {
    if (clientRequestId === null) return undefined;
    const [row] = await db
      .select({ seq: agentEvents.seq })
      .from(agentEvents)
      .where(and(eq(agentEvents.conversationId, conversationId), eq(agentEvents.clientRequestId, clientRequestId)));
    return row?.seq;
  };
  const before = await existing();
  if (before !== undefined) return { seq: before, duplicate: true };
  try {
    const { text, context, voice, rule } = message;
    const liveRun = await findLiveRun(conversationId);
    const [event] = await appendEvents(conversationId, [
      {
        runId: liveRun?.id ?? null,
        body: { type: "user_message", text, ...(context === null ? {} : { context }), ...(voice === null ? {} : { voice }), ...(rule === undefined ? {} : { rule }) },
        ...(clientRequestId === null ? {} : { clientRequestId }),
      },
    ]);
    if (!event) throw new Error("user message was not stored");
    return { seq: event.seq, duplicate: false };
  } catch (error) {
    // appendEvents gave up on a key collision: the same request raced us and won.
    const raced = isUniqueViolation(error) ? await existing() : undefined;
    if (raced === undefined) throw error;
    return { seq: raced, duplicate: true };
  }
}

/** Rows already reported as unreadable: a reader that polls past one says so once, not on every poll. */
const unreadable = new Set<string>();

/**
 * A stored event as clients get it. Null for a row that cannot be read (damaged, or written by other code): it is
 * left out and logged, so that one bad row does not take the conversation's history and its stream down with it.
 */
function toEvent(row: typeof agentEvents.$inferSelect): AgentEvent | null {
  const payload = z.record(z.string(), z.unknown()).safeParse(row.payload);
  const body = agentEventBodySchema.safeParse({ ...payload.data, type: row.type });
  if (body.success) return { ...body.data, seq: row.seq, runId: row.runId, at: toIso(row.createdAt) };
  const key = `${row.conversationId}:${row.seq}`;
  if (!unreadable.has(key)) console.error(`[agent] event ${row.seq} (${row.type}) of conversation ${row.conversationId} cannot be read and is left out:\n${z.prettifyError(body.error)}`);
  unreadable.add(key);
  return null;
}

/** Events after a cursor, oldest first: what a stream reader asks for on every poll. */
export async function loadEvents(conversationId: string, afterSeq: number, limit = 500): Promise<AgentEvent[]> {
  const rows = await db
    .select()
    .from(agentEvents)
    .where(and(eq(agentEvents.conversationId, conversationId), gt(agentEvents.seq, afterSeq)))
    .orderBy(asc(agentEvents.seq))
    .limit(limit);
  return rows.flatMap((row) => toEvent(row) ?? []);
}

/**
 * Every approval this conversation asked for, in its latest known state, oldest first. The log holds the request
 * (`approval_required`) and each decision the approvals code published (`approval_updated`); the last one wins.
 */
export async function loadApprovals(conversationId: string): Promise<Approval[]> {
  const rows = await db
    .select({ payload: agentEvents.payload })
    .from(agentEvents)
    .where(and(eq(agentEvents.conversationId, conversationId), inArray(agentEvents.type, ["approval_required", "approval_updated"])))
    .orderBy(asc(agentEvents.seq));
  const latest = new Map<string, Approval>();
  for (const row of rows) {
    const { approval } = z.object({ approval: approvalSchema }).parse(row.payload);
    latest.set(approval.id, approval);
  }
  return [...latest.values()];
}

const SNAPSHOT_EVENTS = 3_000;

/**
 * The conversation's history up to now. Token deltas of finished runs are left out (their `assistant_message`
 * carries the full text), so the snapshot stays small; the deltas of a run in flight are included.
 */
export async function loadSnapshot(conversationId: string): Promise<{ cursor: number; events: AgentEvent[] }> {
  const [head] = await db
    .select({ cursor: sql<number>`coalesce(max(${agentEvents.seq}), 0)`.mapWith(Number) })
    .from(agentEvents)
    .where(eq(agentEvents.conversationId, conversationId));
  const cursor = head?.cursor ?? 0;
  const rows = await db
    .select()
    .from(agentEvents)
    .where(
      and(
        eq(agentEvents.conversationId, conversationId),
        lte(agentEvents.seq, cursor),
        sql`(${agentEvents.type} not in ('text_delta', 'reasoning_delta')
          or ${agentEvents.runId} in (select r.id from agent_runs r where r.conversation_id = ${conversationId} and r.status = 'running'))`,
      ),
    )
    .orderBy(desc(agentEvents.seq))
    .limit(SNAPSHOT_EVENTS);
  return { cursor, events: rows.reverse().flatMap((row) => toEvent(row) ?? []) };
}

// ── Runs ────────────────────────────────────────────────────────────────────

/** A run this process drives. Transcript writes and the final status are conditional on still holding the lease. */
export interface DrivenRun {
  id: string;
  conversationId: string;
  userId: string;
  driverId: string;
}

const runRowSchema = z.object({ id: z.string(), conversation_id: z.string(), user_id: z.string() });

/**
 * Starts a run for the user messages that are waiting, already leased to `driverId`. Null when nothing is
 * waiting or the conversation already has a live run (the partial unique index turns that race into a no-op).
 */
export async function startRun(conversationId: string, model: string, driverId: string): Promise<DrivenRun | null> {
  const rows = await db.execute(sql`
    insert into agent_runs (conversation_id, user_id, input_text, model, driver_id, heartbeat_at)
    select c.id, c.user_id, waiting.text, ${model}::text, ${driverId}::uuid, now()
    from conversations c
    cross join lateral (${waitingMessages(conversationId)} limit 1) waiting
    where c.id = ${conversationId}
    on conflict do nothing
    returning id, conversation_id, user_id`);
  const row = z.array(runRowSchema).parse([...rows])[0];
  return row ? { id: row.id, conversationId: row.conversation_id, userId: row.user_id, driverId } : null;
}

/** The conversation's live run, and whether its driver has stopped checking in (crash, serverless timeout). */
export async function findLiveRun(conversationId: string): Promise<{ id: string; orphaned: boolean } | null> {
  const [row] = await db
    .select({
      id: agentRuns.id,
      orphaned: sql<boolean>`${agentRuns.heartbeatAt} is null or ${agentRuns.heartbeatAt} < ${leaseExpiry}`,
    })
    .from(agentRuns)
    .where(and(eq(agentRuns.conversationId, conversationId), eq(agentRuns.status, "running")));
  return row ?? null;
}

/** The conversation a run belongs to: lets code outside the loop (an approval being decided) post into the right chat. */
export async function findRunConversation(runId: string): Promise<string | null> {
  const [row] = await db.select({ conversationId: agentRuns.conversationId }).from(agentRuns).where(eq(agentRuns.id, runId));
  return row?.conversationId ?? null;
}

/** Takes the lease of a live run whose driver went silent. Null if another instance was faster. */
export async function takeOverRun(runId: string, driverId: string): Promise<DrivenRun | null> {
  const [row] = await db
    .update(agentRuns)
    .set({ driverId, heartbeatAt: sql`now()` })
    .where(
      and(
        eq(agentRuns.id, runId),
        eq(agentRuns.status, "running"),
        or(isNull(agentRuns.heartbeatAt), lt(agentRuns.heartbeatAt, leaseExpiry)),
      ),
    )
    .returning({ id: agentRuns.id, conversationId: agentRuns.conversationId, userId: agentRuns.userId });
  return row ? { ...row, driverId } : null;
}

/** Renews the lease. `"lost"` = the run ended or another instance took over; stop writing. */
export async function heartbeat(run: DrivenRun): Promise<"ok" | "interrupt" | "lost"> {
  const [row] = await db
    .update(agentRuns)
    .set({ heartbeatAt: sql`now()` })
    .where(and(eq(agentRuns.id, run.id), eq(agentRuns.driverId, run.driverId), eq(agentRuns.status, "running")))
    .returning({ interruptRequestedAt: agentRuns.interruptRequestedAt });
  if (!row) return "lost";
  return row.interruptRequestedAt === null ? "ok" : "interrupt";
}

/** The stop button: flags the conversation's live run. Any instance's driver sees it on its next heartbeat. */
export async function requestInterrupt(conversationId: string): Promise<string | null> {
  const [row] = await db
    .update(agentRuns)
    .set({ interruptRequestedAt: sql`now()` })
    .where(and(eq(agentRuns.conversationId, conversationId), eq(agentRuns.status, "running")))
    .returning({ id: agentRuns.id });
  return row?.id ?? null;
}

export async function recordUsage(runId: string, usage: Usage | null, provider: string | null): Promise<void> {
  if (usage === null && provider === null) return;
  await db
    .update(agentRuns)
    .set({
      ...(provider === null ? {} : { provider }),
      ...(usage === null
        ? {}
        : {
            promptTokens: sql`coalesce(${agentRuns.promptTokens}, 0) + ${usage.promptTokens}`,
            completionTokens: sql`coalesce(${agentRuns.completionTokens}, 0) + ${usage.completionTokens}`,
            costUsd: sql`coalesce(${agentRuns.costUsd}, 0) + ${usage.costUsd ?? 0}`,
          }),
    })
    .where(eq(agentRuns.id, runId));
}

/** Ends the run. False if this driver no longer holds it (then nothing was changed). */
export async function finishRun(run: DrivenRun, end: { status: RunEndStatus; outputText: string | null; error: string | null }): Promise<boolean> {
  const rows = await db
    .update(agentRuns)
    .set({
      status: end.status,
      outputText: end.outputText === null ? null : storableText(end.outputText),
      error: end.error === null ? null : storableText(end.error),
      completedAt: sql`now()`,
      latencyMs: sql`(extract(epoch from now() - ${agentRuns.createdAt}) * 1000)::int`,
    })
    .where(and(eq(agentRuns.id, run.id), eq(agentRuns.driverId, run.driverId), eq(agentRuns.status, "running")))
    .returning({ id: agentRuns.id });
  return rows.length > 0;
}

// ── Transcript ──────────────────────────────────────────────────────────────

const userContentSchema = z.object({ content: z.string(), context: messageContextSchema.optional(), rule: z.string().optional() });
const toolContentSchema = z.object({ content: z.string() });
const assistantContentSchema = z.object({ content: z.string().nullable(), tool_calls: z.array(toolCallSchema).optional() });

/** The model's live transcript, oldest first: everything after the compaction cursor (what is before it lives on in the summary). */
export async function loadTranscript(conversationId: string, limit = TRANSCRIPT_ROWS): Promise<TranscriptMessage[]> {
  const rows = await db
    .select()
    .from(agentMessages)
    .where(
      and(
        eq(agentMessages.conversationId, conversationId),
        gt(agentMessages.id, sql`(select c.compacted_through from conversations c where c.id = ${conversationId})`),
      ),
    )
    .orderBy(desc(agentMessages.id))
    .limit(limit);
  const answered = new Set<string>();
  return rows.reverse().flatMap((row): TranscriptMessage[] => {
    const base = { id: row.id, runId: row.runId };
    if (row.role === "user") return [{ ...base, role: "user", ...userContentSchema.parse(row.content) }];
    if (row.role === "assistant") {
      const { content, tool_calls } = assistantContentSchema.parse(row.content);
      return [{ ...base, role: "assistant", content, toolCalls: tool_calls ?? [] }];
    }
    // A tool call has exactly one result on the wire, whatever a crash-and-resume left behind.
    if (row.role === "tool" && row.toolCallId !== null && !answered.has(row.toolCallId)) {
      answered.add(row.toolCallId);
      return [{ ...base, role: "tool", content: toolContentSchema.parse(row.content).content, toolCallId: row.toolCallId }];
    }
    return [];
  });
}

/** The rolling summary of the compacted part of the transcript, and the cursor it covers. */
export async function loadSummary(conversationId: string): Promise<{ summary: string | null; compactedThrough: number }> {
  const [row] = await db
    .select({ summary: conversations.summary, compactedThrough: conversations.compactedThrough })
    .from(conversations)
    .where(eq(conversations.id, conversationId));
  return row ?? { summary: null, compactedThrough: 0 };
}

/**
 * Replaces the summary and moves the cursor forward in one statement, so the model never sees one without the other.
 * False = another compaction moved the cursor first; this one is dropped.
 */
export async function saveCompaction(conversationId: string, from: number, through: number, summary: string): Promise<boolean> {
  if (through <= from) return false;
  const rows = await db
    .update(conversations)
    .set({ summary, compactedThrough: through })
    .where(and(eq(conversations.id, conversationId), eq(conversations.compactedThrough, from)))
    .returning({ id: conversations.id });
  return rows.length > 0;
}

/** Thrown by a transcript write when another instance has taken the run over; the driver stops without a trace. */
export class LeaseLostError extends Error {}

/**
 * Appends a transcript row only while `run.driverId` still holds the run, so a driver that stalled and was
 * replaced cannot interleave its messages with its successor's.
 */
async function appendMessage(
  run: DrivenRun,
  message: { role: "assistant" | "tool"; content: JsonObject; toolName: string | null; toolCallId: string | null },
): Promise<void> {
  const rows = await db.execute(sql`
    insert into agent_messages (run_id, conversation_id, role, content, tool_name, tool_call_id)
    select r.id, r.conversation_id, ${message.role}::message_role, ${JSON.stringify(storable(message.content))}::jsonb,
      ${message.toolName === null ? null : storableText(message.toolName)}::text, ${message.toolCallId}::text
    from agent_runs r
    where r.id = ${run.id} and r.driver_id = ${run.driverId} and r.status = 'running'
    returning id`);
  if (rows.length === 0) throw new LeaseLostError();
}

export function appendAssistantMessage(run: DrivenRun, content: string | null, toolCalls: readonly ToolCall[]): Promise<void> {
  return appendMessage(run, {
    role: "assistant",
    content: toolCalls.length > 0 ? { content, tool_calls: [...toolCalls] } : { content },
    toolName: null,
    toolCallId: null,
  });
}

/** What stands in for a tool result that could not be stored. It claims nothing about what the tool did. */
const RESULT_NOT_SAVED = "The result of this call could not be saved. If the call was to move money or change the wallet, it may have been carried out: check the wallet's history before trying it again.";

/**
 * Every tool call gets an answer in the transcript: a call left open is carried out again by the next run. So a
 * result the database refuses is replaced by a short one that says so.
 */
export async function appendToolResult(run: DrivenRun, call: ToolCall, content: string): Promise<void> {
  const answer = (text: string) => appendMessage(run, { role: "tool", content: { content: text }, toolName: call.function.name, toolCallId: call.id });
  try {
    await answer(content);
  } catch (error) {
    if (error instanceof LeaseLostError) throw error;
    console.error(`[agent] the result of ${call.function.name} (${call.id}) could not be stored`, error);
    await answer(RESULT_NOT_SAVED);
  }
}

// ── Users ───────────────────────────────────────────────────────────────────

export interface AgentUser {
  displayName: string;
  /** Preferred language: "en" or "ka". The model still follows the language the user actually writes in. */
  locale: string;
  timezone: string;
}

export async function getUser(userId: string): Promise<AgentUser | null> {
  const [row] = await db
    .select({ displayName: users.displayName, locale: users.locale, timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId));
  return row ?? null;
}

/**
 * DEV ONLY: the user every unauthenticated local request and the CLI harness act as. Created on first use.
 * Another `handle` gives the harness a user with an empty chat. Real users come from onboarding; nothing in
 * production code paths may call this.
 */
export async function ensureDemoUser(handle = "demo"): Promise<string> {
  if (process.env.NODE_ENV === "production") throw new Error("the demo user does not exist in production");
  const [row] = await db
    .insert(users)
    .values({ displayName: "Demo", handle })
    .onConflictDoUpdate({ target: users.handle, set: { handle } })
    .returning({ id: users.id });
  if (!row) throw new Error("could not create the demo user");
  return row.id;
}

// ── Voice recordings ────────────────────────────────────────────────────────

export async function saveAudio(userId: string, audio: { bytes: Buffer; mimeType: string; durationMs: number; transcript: string }): Promise<string> {
  const [row] = await db
    .insert(agentAudio)
    .values({ userId, ...audio })
    .returning({ id: agentAudio.id });
  if (!row) throw new Error("the recording was not stored");
  return row.id;
}

/** How long one of the user's recordings is; null if they have none with this id. */
export async function findAudioDuration(userId: string, audioId: string): Promise<number | null> {
  const [row] = await db
    .select({ durationMs: agentAudio.durationMs })
    .from(agentAudio)
    .where(and(eq(agentAudio.id, audioId), eq(agentAudio.userId, userId)));
  return row?.durationMs ?? null;
}

/** One of the user's recordings, to play it back; null if they have none with this id. */
export async function loadAudio(userId: string, audioId: string): Promise<{ bytes: Buffer; mimeType: string } | null> {
  if (!z.uuid().safeParse(audioId).success) return null;
  const [row] = await db
    .select({ bytes: agentAudio.bytes, mimeType: agentAudio.mimeType })
    .from(agentAudio)
    .where(and(eq(agentAudio.id, audioId), eq(agentAudio.userId, userId)));
  return row ?? null;
}
