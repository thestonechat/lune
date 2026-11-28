"use client";

import type { ChatItem } from "@lune/agent/client";
import { Check, ChevronDown, CircleSlash, LoaderCircle, X } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "./format";
import { InfoTip } from "./InfoTip";

export type ToolStep = Extract<ChatItem, { kind: "tool" }>;
type State = "running" | "done" | "failed" | "stopped";

const RESULT = {
  done: { Icon: Check, className: "text-ok" },
  failed: { Icon: X, className: "text-danger" },
  stopped: { Icon: CircleSlash, className: "text-muted" },
} as const;

const SPOKEN: Record<State, string> = { running: "In progress", done: "Done", failed: "Failed", stopped: "Stopped" };
const TEXT: Record<State, string> = { running: "text-ink", done: "text-muted", failed: "text-danger", stopped: "text-muted" };

const stateOf = (step: ToolStep): State => (step.stopped ? "stopped" : step.status);
/** The event's own words: the label while running, the past-tense summary once it reported back. */
const textOf = (step: ToolStep) => (step.status === "running" ? step.label : (step.summary ?? step.label));
/** The longer reason behind a result, shown under the "i". */
const detailOf = (step: ToolStep): string | null => step.detail || null;

interface Headline {
  state: State;
  text: string;
  detail: string | null;
}

/** What a collapsed group says: the step in progress, else what went wrong, else what was done, else a count. */
function headline(steps: ToolStep[]): Headline {
  const pick = (step: ToolStep): Headline => ({ state: stateOf(step), text: textOf(step), detail: detailOf(step) });
  const running = steps.findLast((s) => s.status === "running");
  if (running) return pick(running);
  const failed = steps.findLast((s) => stateOf(s) === "failed");
  if (failed) return pick(failed);
  const acted = steps.findLast((s) => s.toolKind === "act" && s.status === "done");
  if (acted) return pick(acted);
  if (steps.every((s) => stateOf(s) === "stopped")) return { state: "stopped", text: "Stopped", detail: null };
  const text = steps.every((s) => s.toolKind === "read") ? `Checked ${steps.length} sources` : `Took ${steps.length} steps`;
  return { state: "done", text, detail: null };
}

/**
 * Spinner while running; once it resolves, the spinner shrinks away as the result icon pops in over it. Only an icon
 * that mounted mid-run animates, so finished history renders still.
 */
function Status({ state }: { state: State }) {
  const [live] = useState(state === "running");
  const result = state === "running" ? null : RESULT[state];
  return (
    <>
      <span aria-hidden className="grid size-4 shrink-0 *:col-start-1 *:row-start-1 *:size-4">
        <LoaderCircle
          className={cn(
            "animate-spin text-accent transition-discrete motion-safe:transition-[opacity,scale,display] motion-safe:duration-200",
            result && "hidden scale-50 opacity-0",
          )}
        />
        {result && <result.Icon key={state} className={cn(result.className, live && "motion-safe:animate-pop")} />}
      </span>
      <span className="sr-only">{SPOKEN[state]}: </span>
    </>
  );
}

function StepRow({ step }: { step: ToolStep }) {
  const state = stateOf(step);
  const detail = detailOf(step);
  return (
    <li className="flex min-h-7 flex-wrap items-center gap-x-2 text-[14px] leading-snug">
      <Status state={state} />
      <span className={cn("min-w-0", TEXT[state])}>{textOf(step)}</span>
      {detail && <InfoTip text={detail} />}
    </li>
  );
}

/**
 * What Lune did for one answer. One step reads as a single row; several fold into one expandable row whose headline
 * is the step in progress, the failure, the action taken, or "Checked 4 sources". Widget calls aren't steps: the
 * widget itself shows up right after.
 */
export function ToolSteps({ steps: all }: { steps: ToolStep[] }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const steps = all.filter((step) => step.category !== "widget");
  const [only] = steps;
  if (!only) return null;
  if (steps.length === 1)
    return (
      <ul>
        <StepRow step={only} />
      </ul>
    );

  const head = headline(steps);
  return (
    <div>
      <div className="flex min-h-7 flex-wrap items-center gap-x-1 text-[14px] leading-snug">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onClick={() => setOpen((o) => !o)}
          className="-mx-1.5 flex min-h-7 min-w-0 items-center gap-2 rounded-lg px-1.5 text-left transition-colors hover:bg-surface-2"
        >
          <Status state={head.state} />
          <span className={cn("min-w-0", TEXT[head.state])}>{head.text}</span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform duration-150", open && "rotate-180")} aria-hidden />
          <span className="sr-only">{open ? "Hide" : "Show"} all {steps.length} steps</span>
        </button>
        {head.detail && <InfoTip text={head.detail} />}
      </div>
      {open && (
        <ul id={listId} className="mt-1 ml-2 border-l border-line pl-3.5">
          {steps.map((step) => (
            <StepRow key={step.id} step={step} />
          ))}
        </ul>
      )}
    </div>
  );
}
