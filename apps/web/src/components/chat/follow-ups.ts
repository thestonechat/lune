import type { ChatItem } from "@lune/agent/client";

/** Next questions that make sense after what Lune just showed (the items of its last answer). */
export function followUps(answer: ChatItem[]): string[] {
  const widgets = answer.flatMap((item) => (item.kind === "widget" ? [item.widget.type] : []));
  if (widgets.includes("price_chart")) return ["Anything else in the news?", "How am I doing?", "Buy $40 of SOL"];
  if (widgets.includes("tx_result") || widgets.includes("approval_request")) return ["What's my daily limit?", "How am I doing?"];
  if (widgets.includes("portfolio")) return ["Why did SOL dump this morning?", "DCA $10 into SOL daily"];
  return [];
}
