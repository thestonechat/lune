"use client";

import { Check, Clock, ShieldX, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { QrCode } from "@lune/ui/wallet";
import { formatJoinCode } from "@lune/core/contracts";
import { isApiError } from "@/lib/api/client";
import { JOIN_TAB_KEY, writeTab } from "@/lib/tab-storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Notice } from "@/components/ui/notice";
import { formatCountdown, useCountdown } from "@/hooks/use-countdown";
import { useCancelJoin, useJoinStatus, type StoredJoin } from "@/hooks/use-join";

/**
 * The new device shows its code and waits: pending (code + QR) → claimed (whose wallet accepted, with a way out)
 * → completed (signed in, off to Home) | rejected | expired. "Cancel" / "Not my wallet" close the request on the server.
 */
export function JoinWaiting({ join, onRestart }: { join: StoredJoin; onRestart: () => void }) {
  const router = useRouter();
  const { data, error, refetch } = useJoinStatus(join);
  const msLeft = useCountdown(join.expiresAt);
  const status = data?.status;
  const cancel = useCancelJoin(join);
  // Cancelled too late: an owner had already signed, so this device is on their wallet (the poll brings the session).
  const tooLate = isApiError(cancel.error, "conflict");
  const gone = status === "expired" || isApiError(error, "expired") || isApiError(error, "not_found") || (status === "pending" && msLeft === 0);

  // The session arrived (saved by useJoinStatus): go in. The token is dropped once we've left.
  useEffect(() => {
    if (status !== "completed") return;
    router.replace("/");
    window.setTimeout(() => writeTab(JOIN_TAB_KEY, null), 1500);
  }, [status, router]);

  if (status === "completed" || tooLate) {
    const body = tooLate ? "Too late to cancel: it was already approved, so this device is an owner of that wallet now." : "This device is now an owner of the wallet. Opening it…";
    return <Outcome Icon={Check} tone="ok" title="You're in." body={body} />;
  }
  if (status === "rejected" && data?.cancelled) return <Outcome Icon={ShieldX} tone="warn" title="Request cancelled" body="This device took its request back. Nothing was added. Start over whenever you're ready." onRestart={onRestart} />;
  if (status === "rejected") return <Outcome Icon={ShieldX} tone="danger" title="Not approved" body="Nothing was added. If that was a mistake, start over and approve it on your other device." onRestart={onRestart} />;
  if (gone) return <Outcome Icon={Clock} tone="warn" title="This code expired" body="Codes work once, for a few minutes. Start over for a new one." onRestart={onRestart} />;
  if (error) {
    return (
      <Outcome Icon={Clock} tone="warn" title="Can't reach Lune" body="Check your connection. Your request is still waiting." onRestart={onRestart}>
        <Button variant="secondary" size="lg" block onClick={() => void refetch()}>
          Try again
        </Button>
      </Outcome>
    );
  }

  if (status === "claimed" && data?.wallet) {
    return (
      <div className="flex flex-1 flex-col pt-8 pb-2" role="status" aria-live="polite">
        <h1 className="font-display text-[38px] leading-[1.05] tracking-[-0.015em] text-balance">{data.wallet.displayName ? `Joining ${data.wallet.displayName}’s wallet` : "Joining a Lune wallet"}</h1>
        <p className="mt-2 text-[15px] text-muted text-pretty">Waiting for them to approve this device with Face ID on their phone or browser.</p>
        <Notice tone="warn" title="Not your wallet?" className="mt-6">
          Someone else typed your code. Stop here and this device stays out.
        </Notice>
        <div className="mt-auto space-y-3 pt-6">
          <CancelRequest cancel={cancel} label="Not my wallet" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col pt-8 pb-2">
      <h1 className="font-display text-[38px] leading-[1.05] tracking-[-0.015em] text-balance">Link this device</h1>
      <p className="mt-2 text-[15px] text-muted text-pretty">
        On a phone or browser that has your Lune wallet, scan this code, or open You → Link a device and type it in.
      </p>
      <QrCode value={join.url} label={`QR code to link this device, code ${formatJoinCode(join.code)}`} className="mx-auto mt-7 w-52" />
      <p className="mt-6 text-center font-mono text-[34px] tracking-[0.12em] tabular-nums" aria-label={`Code ${join.code.split("").join(" ")}`}>
        {formatJoinCode(join.code)}
      </p>
      <p className="mt-1 text-center font-mono text-[12px] text-muted tabular-nums" role="timer">
        Expires in {formatCountdown(msLeft)}
      </p>
      <div className="mt-auto space-y-3 pt-6">
        <CancelRequest cancel={cancel} label="Cancel" />
      </div>
    </div>
  );
}

function CancelRequest({ cancel, label }: { cancel: ReturnType<typeof useCancelJoin>; label: string }) {
  return (
    <>
      {cancel.error && (
        <Notice tone="danger" title="Couldn't cancel">
          {cancel.error.message} Your request is still open.
        </Notice>
      )}
      <Button variant="ghost" size="lg" block disabled={cancel.isPending} onClick={() => cancel.mutate()}>
        {cancel.isPending ? "Cancelling…" : label}
      </Button>
    </>
  );
}

const tones = { ok: "border-ok/40 bg-ok/10 text-ok", warn: "border-warn/35 bg-warn/10 text-warn", danger: "border-danger/40 bg-danger/10 text-danger" };

function Outcome({ Icon, tone, title, body, onRestart, children }: { Icon: LucideIcon; tone: keyof typeof tones; title: string; body: string; onRestart?: () => void; children?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col pb-2" role="status">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <span className={cn("inline-flex size-20 items-center justify-center rounded-[24px] border", tones[tone])}>
          <Icon className="size-9" strokeWidth={1.6} aria-hidden />
        </span>
        <h1 className="mt-7 font-display text-[34px] leading-[1.08] tracking-[-0.015em] text-balance">{title}</h1>
        <p className="mx-auto mt-2.5 max-w-80 text-[15px] text-muted text-pretty">{body}</p>
      </div>
      <div className="space-y-3">
        {children}
        {onRestart && (
          <Button variant={children ? "ghost" : "secondary"} size="lg" block onClick={onRestart}>
            Start over
          </Button>
        )}
      </div>
    </div>
  );
}
