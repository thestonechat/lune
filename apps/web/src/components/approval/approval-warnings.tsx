import { ShieldAlert } from "lucide-react";
import type { Warning } from "@/lib/api/types";
import { Notice, type NoticeTone } from "@/components/ui/notice";

const titles: Record<Warning["code"], string> = {
  possible_manipulation: "This request may come from a manipulated AI",
  first_time_recipient: "New recipient",
  not_in_allowlist: "Not one of your saved contacts",
  exceeds_allowance: "Over the agent's daily limit",
  lookalike_address: "Looks like a saved address, but isn't",
  drains_balance: "Empties your balance",
  unknown_token: "Unknown token",
  high_price_impact: "High price impact",
  would_fail: "Solana would reject this",
};

const tones: Record<Warning["severity"], NoticeTone> = { danger: "danger", warning: "warn", info: "info" };
const rank: Record<Warning["severity"], number> = { danger: 0, warning: 1, info: 2 };

/** Manipulation first (it changes how to read everything else), then by severity. */
const byImportance = (a: Warning, b: Warning) =>
  Number(b.code === "possible_manipulation") - Number(a.code === "possible_manipulation") || rank[a.severity] - rank[b.severity];

export function ApprovalWarnings({ warnings }: { warnings: Warning[] }) {
  if (!warnings.length) return null;
  const sorted = [...warnings].sort(byImportance);
  return (
    <section aria-label="Warnings" className="space-y-2.5">
      {sorted.map((w) =>
        w.code === "possible_manipulation" ? (
          <ManipulationBanner key={w.code} message={w.message} />
        ) : (
          <Notice key={w.code} tone={tones[w.severity]} title={titles[w.code]}>
            {w.message}
          </Notice>
        ),
      )}
    </section>
  );
}

function ManipulationBanner({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-card border-2 border-danger/55 bg-danger/12 p-5">
      <span className="inline-flex size-11 items-center justify-center rounded-full bg-danger/20 text-danger">
        <ShieldAlert className="size-6" aria-hidden />
      </span>
      <h2 className="mt-3 font-display text-[28px] leading-[1.1] text-balance">{titles.possible_manipulation}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-ink/85 text-pretty">{message}</p>
    </div>
  );
}

/** For a device that asked to join by itself (`add_signer` with `requestedByNewDevice`): anyone with a code can ask. */
export function NewDeviceWarning() {
  return (
    <Notice tone="danger" title="Only approve if you started this on your other device">
      Anyone can ask to join with a code. Whoever you let in gets full control of your money. If someone sent you this code or link, reject it.
    </Notice>
  );
}
