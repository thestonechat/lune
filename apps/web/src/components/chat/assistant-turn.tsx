"use client";

import type { ChatItem } from "@lune/agent/client";
import { CircleSlash } from "lucide-react";
import { LuneMark } from "@/components/ui/lune-mark";
import { Notice } from "@/components/ui/notice";
import { type ToolStep, ToolSteps, WidgetView } from "@lune/ui/chat";
import { widgetAdapters } from "./widget-adapters";

/** Lune's side between two user messages: anything in the timeline that isn't a user item. */
export type AnswerItem = Exclude<ChatItem, { kind: "user" }>;
type Block = { kind: "tools"; id: string; steps: ToolStep[] } | Exclude<AnswerItem, ToolStep>;

/** Consecutive tool calls read as one step list. */
function toBlocks(items: AnswerItem[]): Block[] {
  const blocks: Block[] = [];
  for (const item of items) {
    const last = blocks.at(-1);
    if (item.kind !== "tool") blocks.push(item);
    else if (last?.kind === "tools") last.steps.push(item);
    else blocks.push({ kind: "tools", id: item.id, steps: [item] });
  }
  return blocks;
}

function Caret() {
  return <span aria-hidden className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[3px] animate-shimmer rounded-full bg-accent" />;
}

/** "Working on it" while the model thinks; the latest line of its reasoning, quietly, when there is one. */
export function Thinking({ reasoning }: { reasoning: string | null }) {
  const line = reasoning?.trim().split("\n").at(-1);
  return (
    <div className="flex min-h-7 items-center gap-2 text-[14px] text-muted" aria-label="Lune is thinking">
      <LuneMark className="size-4 shrink-0 animate-shimmer text-accent" />
      <span className="min-w-0 truncate">{line || "Thinking…"}</span>
    </div>
  );
}

export function AssistantTurn({ items }: { items: AnswerItem[] }) {
  return (
    <div className="space-y-3">
      {toBlocks(items).map((block) => {
        switch (block.kind) {
          case "tools":
            return <ToolSteps key={block.id} steps={block.steps} />;
          case "assistant":
            // Said while calling tools: a progress note, not the answer.
            if (block.interim) return <p key={block.id} className="text-[14px] leading-snug text-muted">{block.text}</p>;
            return (
              <div key={block.id} className="space-y-2.5 text-[16px] leading-relaxed text-pretty" aria-busy={block.streaming || undefined}>
                {block.text.split(/\n{2,}/).map((para, j, all) => (
                  <p key={j}>
                    {para}
                    {block.streaming && j === all.length - 1 && <Caret />}
                  </p>
                ))}
              </div>
            );
          case "widget":
            return <WidgetView key={block.id} widget={block.widget} adapters={widgetAdapters} />;
          case "notice":
            return block.status === "interrupted" ? (
              <p key={block.id} className="flex items-center gap-1.5 text-[13px] text-muted">
                <CircleSlash className="size-3.5" aria-hidden />
                Stopped
              </p>
            ) : (
              <Notice key={block.id} tone="danger" title="Lune couldn't finish that">
                {block.text ?? "Something went wrong on Lune's side. Try asking again."}
              </Notice>
            );
        }
      })}
    </div>
  );
}
