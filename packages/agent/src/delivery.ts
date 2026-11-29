/**
 * Handing the user messages that are waiting in the event log to a run: the safe point of mid-run injection.
 * Two statements that belong with store.ts. Which messages a run takes is decided between them, by `deliverThrough`
 * (transcript.ts): a rule's message is only ever the first one of a run.
 */
import { db } from "@lune/db";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DrivenRun } from "./store";
import type { WaitingMessage } from "./transcript";

/** A user message (`agent_events e`) that no run has been handed yet: one after the last message in the transcript. */
const waiting = (conversationId: string) => sql`
  e.conversation_id = ${conversationId} and e.type = 'user_message'
  and e.seq > (select coalesce(max(m.event_seq), 0) from agent_messages m where m.conversation_id = ${conversationId})`;

/** The user messages the run loop has not yet handed to the model, oldest first. */
export async function waitingMessages(conversationId: string): Promise<WaitingMessage[]> {
  const rows = await db.execute(sql`
    select e.seq, (e.payload->>'rule') is not null as rule from agent_events e
    where ${waiting(conversationId)}
    order by e.seq`);
  return z.array(z.object({ seq: z.coerce.number(), rule: z.boolean() })).parse([...rows]);
}

/**
 * Moves the waiting user messages up to seq `through` from the event log into the transcript, in one statement.
 * Only the run's driver calls this, and only when no tool call is unanswered.
 * Returns the seqs of the delivered `user_message` events.
 */
export async function deliverMessages(run: DrivenRun, through: number): Promise<number[]> {
  const rows = await db.execute(sql`
    insert into agent_messages (run_id, conversation_id, role, content, event_seq)
    select r.id, r.conversation_id, 'user'::message_role,
      jsonb_strip_nulls(jsonb_build_object('content', e.payload->>'text', 'context', e.payload->'context', 'rule', e.payload->'rule')), e.seq
    from agent_runs r
    join agent_events e on ${waiting(run.conversationId)} and e.seq <= ${through}::bigint
    where r.id = ${run.id} and r.driver_id = ${run.driverId} and r.status = 'running'
    order by e.seq
    returning event_seq`);
  return z.array(z.object({ event_seq: z.coerce.number() })).parse([...rows]).map((row) => row.event_seq);
}
