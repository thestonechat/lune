"use client";

import { CircleCheck, CircleX, Clock, LoaderCircle, OctagonX, type LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, type ReactNode } from "react";
import type { Approval } from "@/lib/api/types";
import { approvalAmount, approvalTitle } from "@/lib/describe";
import { formatMoney } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { ExplorerLink } from "@/components/ui/explorer-link";
import { easeOut, popSpring } from "@/components/ui/motion";
import { useBaseMint } from "@/hooks/use-allowance";

const tones = {
  ok: "bg-ok/15 text-ok",
  accent: "bg-accent-soft text-accent",
  warn: "bg-warn/15 text-warn",
  danger: "bg-danger/15 text-danger",
  muted: "bg-surface-2 text-muted",
};

/** The success check, drawn: ring first, then the tick. */
function DrawnCheck() {
  const reduce = useReducedMotion();
  const draw = (delay: number, duration: number) => ({
    initial: reduce ? false : { pathLength: 0 },
    animate: { pathLength: 1 },
    transition: { delay, duration, ease: easeOut },
  });
  return (
    <svg viewBox="0 0 24 24" className="size-10" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <motion.circle cx="12" cy="12" r="10" {...draw(0.05, 0.45)} />
      <motion.path d="m9 12 2 2 4-4" {...draw(0.4, 0.3)} />
    </svg>
  );
}

/** Full-height terminal state: icon, serif title, copy, one action. `celebrate` draws the check with a soft pop, a ring and a light haptic. */
export function OutcomeView({
  tone,
  icon: Icon,
  title,
  children,
  action,
  celebrate = false,
}: {
  tone: keyof typeof tones;
  icon: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  celebrate?: boolean;
}) {
  useEffect(() => {
    if (celebrate) navigator.vibrate?.([12, 70, 24]); // ignored where unsupported (iOS)
  }, [celebrate]);
  return (
    <div className="flex flex-1 flex-col pb-safe">
      <div role="status" className="flex flex-1 flex-col items-center justify-center py-12 text-center">
        <motion.span
          className={cn("relative inline-flex size-20 items-center justify-center rounded-full", tones[tone])}
          initial={celebrate ? { scale: 0.8, opacity: 0 } : false}
          animate={{ scale: 1, opacity: 1, transition: popSpring }}
        >
          {celebrate && (
            <motion.span
              aria-hidden
              className="absolute inset-0 rounded-full border-2 border-ok"
              initial={{ scale: 1, opacity: 0.7 }}
              animate={{ scale: 1.9, opacity: 0, transition: { duration: 0.9, ease: easeOut, delay: 0.55 } }}
            />
          )}
          {celebrate ? <DrawnCheck /> : <Icon className={cn("size-10", tone === "accent" && "animate-spin")} aria-hidden />}
        </motion.span>
        <h1 className="mt-6 font-display text-[40px] leading-[1.05] text-balance">{title}</h1>
        {children && <div className="mt-3 max-w-xs text-[16px] leading-relaxed text-muted text-pretty">{children}</div>}
      </div>
      {action}
    </div>
  );
}

const done: Partial<Record<Approval["payload"]["kind"], string>> = {
  payment: "Sent",
  swap: "Swap done",
  create_rule: "Rule is live",
  update_allowance: "Daily limit updated",
  add_contact_address: "Contact saved",
  add_signer: "Device added",
};


/**
 * `celebrate`: the request was live on this screen (pending or signing), so reaching `executed` is a moment.
 * `backTo`: where "Back to Lune" goes (the chat, when the request came from there).
 */
export function ApprovalOutcome({ approval, celebrate = false, backTo = "/" }: { approval: Approval; celebrate?: boolean; backTo?: string }) {
  const back = (
    <ButtonLink href={backTo} size="lg" block>
      Back to Lune
    </ButtonLink>
  );
  const amount = approvalAmount(approval);
  const what = `${approvalTitle(approval, useBaseMint())}${amount ? ` · ${formatMoney(amount)}` : ""}`;
  const movesMoney = !!approval.simulation;

  switch (approval.status) {
    case "executed":
      return (
        <OutcomeView tone="ok" icon={CircleCheck} title={done[approval.payload.kind] ?? "Approved"} action={back} celebrate={celebrate}>
          <p className="text-ink">{what}</p>
          {approval.explorerUrl && <ExplorerLink href={approval.explorerUrl} signature={approval.signature} className="mt-3" />}
        </OutcomeView>
      );
    case "approved":
      return (
        <OutcomeView tone="accent" icon={LoaderCircle} title="Signed" action={back}>
          {what}. Confirming on Solana…
        </OutcomeView>
      );
    case "rejected":
      return (
        <OutcomeView tone="muted" icon={CircleX} title={movesMoney ? "Nothing was sent" : "Nothing changed"} action={back}>
          {approval.error ?? <>You rejected “{what}”.</>}
        </OutcomeView>
      );
    case "expired":
      return (
        <OutcomeView tone="warn" icon={Clock} title="This request expired" action={back}>
          {movesMoney ? "Nothing was sent." : "Nothing changed."} Ask Lune again if you still want it.
        </OutcomeView>
      );
    case "failed":
      return (
        <OutcomeView tone="danger" icon={OctagonX} title="Transaction failed" action={back}>
          <p>Nothing left your wallet.</p>
          {approval.explorerUrl && <ExplorerLink href={approval.explorerUrl} signature={approval.signature} className="mt-3" />}
        </OutcomeView>
      );
    case "pending":
      return null;
  }
}
