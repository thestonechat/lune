/**
 * Thin display layer over @lune/agent's `Timeline` (the source of truth, folded with their `applyEvent`): groups
 * consecutive agent items into turns, so each turn has one tool list, and keeps messages the agent
 * hasn't read yet at the bottom. The timeline already moves a mid-run message to where the agent picked it up.
 */
import type { ChatItem, MessageContext, MessageVoice, Timeline } from '@lune/agent/client';

type UserItem = Extract<ChatItem, { kind: 'user' }>;
type AgentItem = Exclude<ChatItem, { kind: 'user' }>;
export type TurnPart = Exclude<AgentItem, { kind: 'tool' }>;

/** A tool call as the timeline has it (rendered by `ToolSteps` from @lune/ui/chat). */
export type ToolItem = Extract<ChatItem, { kind: 'tool' }>;

export interface UserBlock {
  kind: 'user';
  id: string;
  text: string;
  context: MessageContext | null;
  /** Spoken: `text` is the transcript. */
  voice: MessageVoice | null;
  /** A rule started this turn (the morning brief): `text` is the rule's name, drawn as a label, not a bubble. */
  rule: boolean;
  at: string;
  /** queued = sent while Lune was busy, not read yet; read = picked up mid-run. */
  delivery: 'sent' | 'queued' | 'read';
}

export interface TurnBlock {
  kind: 'turn';
  id: string;
  /** The turn the active run is writing into. */
  live: boolean;
  tools: ToolItem[];
  parts: TurnPart[];
  /** Latest model thinking while live. */
  thinking: string | null;
}

export type ChatBlock = UserBlock | TurnBlock;

/** A run is working, or the message that starts one is on its way. */
export function isBusy(timeline: Timeline): boolean {
  if (timeline.activeRunId !== null) return true;
  const last = timeline.items.at(-1);
  return last?.kind === 'user' && !last.delivered;
}

const userBlock = (item: UserItem, delivery: UserBlock['delivery']): UserBlock => ({ kind: 'user', id: item.id, text: item.text, context: item.context, voice: item.voice, rule: item.rule, at: item.at, delivery });

export function toBlocks(timeline: Timeline): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  const waiting: UserBlock[] = [];
  const seenApprovals = new Set<string>();
  let turn: TurnBlock | null = null;

  for (const item of timeline.items) {
    if (item.kind === 'user') {
      if (item.midRun && !item.delivered) waiting.push(userBlock(item, 'queued'));
      else {
        turn = null;
        blocks.push(userBlock(item, item.midRun ? 'read' : 'sent'));
      }
      continue;
    }
    if (item.kind === 'widget' && item.widget.type === 'approval_request') {
      if (seenApprovals.has(item.widget.approval.id)) continue;
      seenApprovals.add(item.widget.approval.id);
    }
    if (!turn) {
      turn = { kind: 'turn', id: `${item.kind}:${item.id}`, live: false, tools: [], parts: [], thinking: null };
      blocks.push(turn);
    }
    if (item.kind === 'tool') turn.tools.push(item);
    else turn.parts.push(item);
  }

  if (isBusy(timeline)) {
    const last = blocks.at(-1);
    if (last?.kind === 'turn') blocks[blocks.length - 1] = { ...last, live: true, thinking: timeline.thinking };
    else blocks.push({ kind: 'turn', id: 'live', live: true, tools: [], parts: [], thinking: timeline.thinking });
  }
  return [...blocks, ...waiting];
}

export function runningTool(turn: TurnBlock): ToolItem | undefined {
  return turn.tools.findLast((t) => t.status === 'running');
}
