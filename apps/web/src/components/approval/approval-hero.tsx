import { ShieldAlert } from "lucide-react";
import type { Approval } from "@/lib/api/types";
import { approvalAmount, approvalTitle } from "@/lib/describe";
import { formatEvery, formatMoney } from "@/lib/format";
import { SignedAmount } from "@/components/money/signed-amount";
import { useBaseMint } from "@/hooks/use-allowance";

/** What is being asked, in one glance: plain title, the amount in Instrument Serif. */
export function ApprovalHero({ approval, risky }: { approval: Approval; risky: boolean }) {
  const amount = approvalAmount(approval);
  const base = useBaseMint();
  const p = approval.payload;
  return (
    <section className="flex flex-col items-center pt-6 pb-7 text-center">
      {risky && (
        <p className="mb-3 inline-flex items-center gap-1.5 text-[14px] font-medium text-danger">
          <ShieldAlert className="size-4" aria-hidden />
          Check carefully
        </p>
      )}
      <h1 className="font-display text-[32px] leading-tight text-balance">{approvalTitle(approval, base)}</h1>
      {amount && (
        <SignedAmount change={{ token: amount.token, delta: amount.amount }} signed={false} size="hero" className="mt-3" />
      )}
      {p.kind === "swap" && <p className="mt-3 font-mono text-[14px] text-muted">for ≈ {formatMoney(p.buy)}</p>}
      {p.kind === "update_allowance" && <p className="mt-3 font-mono text-[14px] text-muted">{formatEvery(p.periodSeconds)}</p>}
      {p.kind === "create_rule" && <p className="mt-3 font-mono text-[14px] text-muted">per run</p>}
      {p.kind === "payment" && <p className="mt-3 text-[15px] text-muted">to {p.to.name ?? "an address you haven't saved"}</p>}
    </section>
  );
}
