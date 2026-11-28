/** MOCK — the step vocabulary of the scripted agent (lib/api/mock/agent.ts), played by lib/agent/mock-transport.ts. */
import type { Widget } from '@lune/agent/client';
import type { Approval } from '@lune/core/contracts';
import type { MockState } from './data';

/** A write to the demo state, applied when its step completes. */
export type MockEffect = (state: MockState) => void;

export type MockStep =
  /** A tool call; `widgets` arrive as it finishes. `doneLabel` replaces the label once it ends; `detail` sits behind its "i". */
  | { kind: 'tool'; name: string; label: string; ms: number; ok?: boolean; doneLabel?: string; detail?: string; widgets?: Widget[]; effect?: MockEffect }
  | { kind: 'say'; text: string }
  | { kind: 'show'; widget: Widget }
  | { kind: 'approval'; approval: Approval; effect: MockEffect };

/** `context` = text the user selected on a web page ("Ask Lune about this"). */
export type Request = { text: string; context: string | null };

export const tool = (name: string, label: string, ms: number, extra: Partial<Extract<MockStep, { kind: 'tool' }>> = {}): MockStep => ({ kind: 'tool', name, label, ms, ...extra });
export const say = (text: string): MockStep => ({ kind: 'say', text });
/** Saves the approval right before the card appears (the card reads it back through the API). */
export const ask = (approval: Approval): MockStep => ({ kind: 'approval', approval, effect: (state) => void state.approvals.unshift(approval) });
