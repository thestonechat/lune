"use client";

import type { ChatItem, Timeline } from "@lune/agent/client";
import { RuleLabel } from "@lune/ui/chat";
import { ArrowDown } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Children, useEffect, type ReactNode } from "react";
import { AssistantTurn, Thinking, type AnswerItem } from "./assistant-turn";
import { EmptyState } from "./empty-state";
import { followUps } from "./follow-ups";
import { Suggestions } from "./suggestions";
import { useStickToBottom } from "./use-stick-to-bottom";
import { UserBubble } from "./user-bubble";

type Row = { kind: "user"; item: Extract<ChatItem, { kind: "user" }> } | { kind: "answer"; id: string; items: AnswerItem[] };

/** User messages (and turns a rule started) stand alone; everything Lune produced between two of them is one answer. */
function toRows(items: ChatItem[]): Row[] {
  const rows: Row[] = [];
  for (const item of items) {
    const last = rows.at(-1);
    if (item.kind === "user") rows.push({ kind: "user", item });
    else if (last?.kind === "answer") last.items.push(item);
    else rows.push({ kind: "answer", id: item.id, items: [item] });
  }
  return rows;
}

/** New messages rise in; only the newest row can be new, so a reopened history doesn't cascade. */
const ENTER = "motion-safe:animate-rise";

interface Props {
  timeline: Timeline;
  busy: boolean;
  onSend: (text: string) => void;
  /** Voice messages still transcribing or sending, after the conversation. */
  pending?: ReactNode;
  /** Shown under the conversation (the unreachable state). */
  footer?: ReactNode;
}

export function MessageList({ timeline, busy, onSend, pending, footer }: Props) {
  const { scrollRef, contentRef, detached, pin } = useStickToBottom();
  const rows = toRows(timeline.items);
  const last = rows.at(-1);
  const next = !busy && last?.kind === "answer" ? followUps(last.items) : [];
  // Nothing visibly moving yet: no streaming text, no running tool.
  const thinking = busy && !timeline.items.some((i) => (i.kind === "assistant" && i.streaming) || (i.kind === "tool" && i.status === "running"));
  // A rule's turn (the morning brief) arriving doesn't pull a reader who scrolled up.
  const userCount = timeline.items.filter((i) => i.kind === "user" && !i.rule).length;
  const pendingCount = Children.count(pending);

  // A new message from the owner (typed or a recording on its way) always brings the conversation back into view.
  useEffect(() => {
    if (userCount || pendingCount) pin();
  }, [userCount, pendingCount, pin]);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain px-gutter">
        <div ref={contentRef} className="flex min-h-full flex-col">
          {rows.length === 0 && !footer && !pendingCount ? (
            <EmptyState onPick={onSend} />
          ) : (
            <div role="log" aria-label="Conversation" aria-live="polite" className="space-y-5 pt-2 pb-4">
              {rows.map((row) =>
                row.kind === "user" ? (
                  row.item.rule ? (
                    <RuleLabel key={row.item.id} name={row.item.text} at={row.item.at} className={cn(row === last && ENTER)} />
                  ) : (
                  <UserBubble key={row.item.id} text={row.item.text} voice={row.item.voice} pending={busy && !row.item.delivered} className={cn(row === last && ENTER)} />
                  )
                ) : (
                  <div key={row.id} className={cn(row === last && ENTER)}>
                    <AssistantTurn items={row.items} />
                  </div>
                ),
              )}
              {pending}
              {thinking && <Thinking reasoning={timeline.thinking} />}
              {next.length > 0 && <Suggestions prompts={next} onPick={onSend} className="pt-1" />}
              {footer}
            </div>
          )}
        </div>
      </div>
      {detached && (
        <button
          type="button"
          onClick={pin}
          aria-label="Jump to latest"
          className="absolute bottom-3 left-1/2 inline-flex size-11 -translate-x-1/2 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-lg shadow-bg/60"
        >
          <ArrowDown className="size-5" aria-hidden />
        </button>
      )}
    </div>
  );
}
