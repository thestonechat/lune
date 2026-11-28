import type { LookalikeCheck, Warning } from "@lune/core/contracts";
import { Info, OctagonX, ShieldAlert, TriangleAlert } from "lucide-react";
import { cn } from "../../chat/format";

/** Same look as the chat's simulation warnings (SimulationWidgets), so a risk reads the same everywhere. */
const TONE = {
  danger: { Icon: OctagonX, box: "border-danger/40 bg-danger/10", icon: "text-danger" },
  warning: { Icon: TriangleAlert, box: "border-warn/35 bg-warn/10", icon: "text-warn" },
  info: { Icon: Info, box: "border-accent/25 bg-accent-soft/60", icon: "text-accent" },
} as const;
const RANK: Record<Warning["severity"], number> = { danger: 0, warning: 1, info: 2 };

/** Warnings, most serious first. The message is the whole story: no extra title. */
export function WarningRows({ warnings, compact = false }: { warnings: Warning[]; compact?: boolean }) {
  if (!warnings.length) return null;
  const sorted = [...warnings].sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  return (
    <ul aria-label="Warnings" className="space-y-2">
      {sorted.map((w) => {
        const tone = TONE[w.severity];
        const Icon = w.code === "lookalike_address" || w.code === "possible_manipulation" ? ShieldAlert : tone.Icon;
        return (
          <li
            key={w.code}
            className={cn("flex gap-2.5 rounded-xl border leading-snug text-ink motion-safe:animate-wallet-rise", tone.box, compact ? "p-2.5 text-[13px]" : "p-3 text-[14px]")}
          >
            <Icon className={cn("mt-0.5 size-4 shrink-0", tone.icon)} aria-hidden />
            {w.message}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * What the recipient step knows about a typed address before anything is created: it imitates a saved contact
 * (address poisoning) or it was never paid. The server check names the contact; its own warning copy is replaced by
 * one short line.
 */
export function addressWarnings(check: LookalikeCheck | undefined, firstTime: boolean): Warning[] {
  if (check?.verdict === "lookalike") {
    const name = check.matches.find((m) => m.contact)?.contact?.name;
    return [
      {
        code: "lookalike_address",
        severity: "danger",
        message: name ? `Looks like ${name}'s address, but it's a different one. Check every character.` : "Looks like an address you've used, but it's a different one.",
      },
    ];
  }
  if (firstTime && check?.verdict !== "known") return [{ code: "first_time_recipient", severity: "info", message: "You haven't sent to this address before." }];
  return [];
}
