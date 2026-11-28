"use client";

import { ScanFace, Zap } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { isApiError } from "@/lib/api/client";
import type { Approval } from "@/lib/api/types";
import { AmountDisplay } from "@/components/ui/amount";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { press } from "@/components/ui/motion";
import { LuneMark } from "@/components/ui/lune-mark";
import { Notice } from "@/components/ui/notice";
import { useOnboard, type NewOwner } from "@/hooks/use-me";

const PRESETS = [10, 25, 50, 100] as const;
const MAX_PER_DAY = 10_000;

const chip = (selected: boolean) =>
  cn(
    "h-12 rounded-xl border font-mono text-[15px] tabular-nums transition-[background-color,border-color,color,transform] duration-150",
    press,
    selected ? "border-accent bg-accent text-bg" : "border-line bg-surface-2 text-ink hover:border-accent-deep",
  );

/** Parses the custom field; null when it isn't a usable daily amount (max 2 decimals). */
function parseAmount(raw: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(raw.trim())) return null;
  const n = Number(raw);
  return n > 0 && n <= MAX_PER_DAY ? n : null;
}

export function AllowanceStep({
  owner,
  onDone,
  onRestart,
}: {
  owner: NewOwner;
  /** The wallet exists; `approval` switches the AI on. */
  onDone: (approval: Approval) => void;
  /** The passkey's one-time server challenge is spent: only a new passkey can continue. */
  onRestart: () => void;
}) {
  const onboard = useOnboard();
  const customId = useId();
  const [preset, setPreset] = useState<number | "custom">(50);
  const [custom, setCustom] = useState("");
  const perDay = preset === "custom" ? parseAmount(custom) : preset;

  const spent = isApiError(onboard.error, "expired");
  const finish = () => perDay !== null && onboard.mutate({ ...owner, perDay }, { onSuccess: (response) => onDone(response.approval) });

  return (
    <>
      <div className="flex flex-1 flex-col pt-8 pb-6">
        <h1 className="font-display text-[38px] leading-[1.05] tracking-[-0.015em] text-balance">Set the agent&apos;s daily limit.</h1>
        <p className="mt-2 text-[15px] text-muted text-pretty">Lune can spend up to this much a day without asking.</p>

        <div className="mt-8 flex min-h-16 items-end justify-center" aria-live="polite">
          <AmountDisplay value={perDay === null ? "—" : String(perDay)} unit={`${owner.token.symbol} / day`} size="hero" />
        </div>

        <div role="radiogroup" aria-label="Daily limit" className="mt-6 grid grid-cols-5 gap-2">
          {PRESETS.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={preset === n} onClick={() => setPreset(n)} className={chip(preset === n)}>
              {n}
            </button>
          ))}
          <button type="button" role="radio" aria-checked={preset === "custom"} onClick={() => setPreset("custom")} className={cn(chip(preset === "custom"), "font-sans text-[14px]")}>
            Other
          </button>
        </div>

        {preset === "custom" && (
          <div className="mt-4">
            <label htmlFor={customId} className="mb-2 block text-[14px] font-medium">
              Custom amount <span className="font-normal text-muted">({owner.token.symbol} per day)</span>
            </label>
            <input
              id={customId}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              inputMode="decimal"
              autoFocus
              placeholder="e.g. 40"
              aria-invalid={custom !== "" && perDay === null}
              className="h-12 w-full rounded-[14px] border border-line bg-surface-2 px-4 font-mono text-[16px] text-ink outline-none placeholder:text-muted focus:border-accent-deep aria-invalid:border-danger/60"
            />
            {custom !== "" && perDay === null && <p className="mt-1.5 text-[13px] text-danger">Enter an amount between 0.01 and {MAX_PER_DAY.toLocaleString("en-US")}.</p>}
          </div>
        )}

        <Card className="mt-6 divide-y divide-line">
          <PolicyRow icon={<Zap className="size-5 text-accent" aria-hidden />} title="No prompts" body="Paying saved contacts and running your rules." />
          <PolicyRow icon={<ScanFace className="size-5 text-accent" aria-hidden />} title="Face ID for everything else" body="New people, swaps, anything over the limit." />
        </Card>
        <p className="mt-3 px-1 text-[13px] text-muted">You can change it any time.</p>
      </div>

      <div className="space-y-3 pb-2">
        {onboard.isError && (
          <Notice tone="danger" title="Couldn't create your wallet">
            {spent ? "This passkey request expired. Make a new passkey to continue." : onboard.error.message}
          </Notice>
        )}
        <Button variant="accent" size="lg" block onClick={spent ? onRestart : finish} disabled={perDay === null || onboard.isPending || onboard.isSuccess}>
          {onboard.isPending ? (
            <>
              <LuneMark className="size-6 animate-shimmer" />
              Creating your wallet…
            </>
          ) : spent ? (
            "Make a new passkey"
          ) : (
            "Create wallet"
          )}
        </Button>
      </div>
    </>
  );
}

function PolicyRow({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="flex gap-3 px-4 py-3.5">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-[15px] font-medium leading-snug">{title}</p>
        <p className="mt-0.5 text-[14px] leading-snug text-muted">{body}</p>
      </div>
    </div>
  );
}
