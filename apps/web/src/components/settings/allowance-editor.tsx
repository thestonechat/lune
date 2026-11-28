"use client";

import { useState } from "react";
import { useUpdateAllowance } from "@/hooks/use-allowance";
import type { Allowance } from "@/lib/api/types";
import { toNumber } from "@/lib/format";
import { SectionTitle } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { Button } from "@/components/ui/button";
import { ConfirmWithFaceId } from "@/components/approval/confirm-with-face-id";
import { Field, fieldAria, inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";

const PRESETS = [10, 25, 50, 100, 250];
const MIN = 1;
const MAX = 10_000;

/** Pick a new daily limit; saving goes through the API and is confirmed with Face ID. */
export function AllowanceEditor({ allowance }: { allowance: Allowance }) {
  const current = toNumber(allowance.periodLimit, allowance.token);
  const symbol = allowance.token.symbol;
  const [custom, setCustom] = useState("");
  const [preset, setPreset] = useState<number | null>(null);
  const update = useUpdateAllowance();
  const [confirmed, setConfirmed] = useState<number | null>(null);

  /** Cents precision; validated after rounding so "0.001" can't become a 0/day limit. */
  const customValue = custom.trim() ? Math.round(Number(custom) * 100) / 100 : null;
  const customError =
    customValue === null
      ? null
      : !Number.isFinite(customValue) || customValue < MIN
        ? `Enter at least ${MIN} ${symbol}.`
        : customValue > MAX
          ? `Keep it at ${MAX.toLocaleString("en-US")} ${symbol} or less.`
          : null;
  const draft = customValue !== null ? (customError ? null : customValue) : (preset ?? current);
  const changed = draft !== null && draft !== current;
  // Saving opens the approval for this exact draft; picking another amount starts over.
  const pending = update.data && update.variables === draft ? update.data : null;
  const saved = confirmed !== null && confirmed === draft;

  return (
    <section>
      <SectionTitle>Change the limit</SectionTitle>
      <div className="space-y-4 rounded-card border border-line bg-surface p-4">
        <div role="radiogroup" aria-label="Daily limit presets" className="grid grid-cols-5 gap-2">
          {PRESETS.map((n) => {
            const selected = customValue === null && draft === n;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  setPreset(n);
                  setCustom("");
                }}
                className={cn(
                  "h-11 rounded-xl border font-mono text-[15px] tabular-nums transition-colors",
                  selected ? "border-accent bg-accent text-bg" : "border-line bg-surface-2 text-ink hover:border-accent-deep",
                )}
              >
                {n}
              </button>
            );
          })}
        </div>

        <Field id="allowance-custom" label={`Custom amount (${symbol} a day)`} error={customError}>
          <input
            {...fieldAria("allowance-custom", customError)}
            inputMode="decimal"
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(",", "."))}
            placeholder={String(current)}
            autoComplete="off"
            className={cn(inputClass(!!customError), "font-mono tabular-nums")}
          />
        </Field>

        <p aria-live="polite" className="rounded-xl bg-bg/40 px-3.5 py-3 text-[15px] leading-snug text-pretty">
          {draft === null ? (
            <span className="text-muted">Pick a limit to see what changes.</span>
          ) : changed ? (
            <>
              Lune could send up to <strong className="font-mono font-medium">{draft} {symbol}</strong> a day without asking
              <span className="text-muted"> — {draft > current ? "up" : "down"} from {current}.</span>
            </>
          ) : (
            <span className="text-muted">
              That’s your current limit: up to {current} {symbol} a day without asking.
            </span>
          )}
        </p>

        {update.isError && <Notice tone="danger" title="Nothing changed">{update.error.message}</Notice>}
        {saved && <Notice tone="ok" title={`Limit updated to ${confirmed} ${symbol} a day`} />}

        {pending ? (
          <ConfirmWithFaceId
            approvalId={pending.id}
            doneLabel="Limit updated"
            unchanged="The limit stays as it was."
            onDone={() => {
              setConfirmed(draft);
              update.reset();
            }}
          />
        ) : (
          <Button size="lg" block onClick={() => draft !== null && update.mutate(draft)} disabled={!changed || saved || update.isPending}>
            {update.isPending ? "Saving…" : "Save"}
          </Button>
        )}
      </div>
    </section>
  );
}
