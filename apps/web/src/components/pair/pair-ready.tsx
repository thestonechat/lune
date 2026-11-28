"use client";

import { Laptop } from "lucide-react";
import { useEffect, useState } from "react";
import type { PairingClaimOptions } from "@lune/core/contracts";
import { createPasskey } from "@/lib/passkey";
import { Avatar } from "@/components/ui/avatar";
import { ListGroup, ListRow } from "@/components/ui/list";
import { FaceIdButton } from "@/components/ui/face-id-button";
import { PasskeyNotice } from "@/components/approval/passkey-notice";
import { useClaimPairing } from "@/hooks/use-pairing";
import { DeviceLink } from "./device-link";
import { PairHeading } from "./pair-shell";

/** Seconds until `iso`, ticking once a second. */
function useSecondsLeft(iso: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000));
}

/** Before Face ID: whose wallet, which browser is asking, and how long the code lasts. */
export function PairReady({ code, claim, onExpired, onFailed }: { code: string; claim: PairingClaimOptions; onExpired: () => void; onFailed: () => void }) {
  const add = useClaimPairing(code, claim);
  const secondsLeft = useSecondsLeft(claim.expiresAt);
  const browser = claim.browser ?? "Your browser";
  const state = add.isPending ? "scanning" : add.isSuccess ? "done" : "idle";

  // Once Face ID is up or done, the claim decides; until then the clock does.
  const busy = add.isPending || add.isSuccess;
  useEffect(() => {
    if (secondsLeft === 0 && !busy) onExpired();
  }, [secondsLeft, busy, onExpired]);

  // Face ID starts inside the tap with the options loaded with the screen. After a failure, look the code up again:
  // fresh options if the challenge was spent, `expired` if the code itself is gone.
  const press = () => add.mutate(createPasskey(claim.options), { onError: onFailed });

  return (
    <>
      <div className="flex-1 pt-10 pb-6">
        <DeviceLink state="idle" browser={browser} />
        <PairHeading title="Add Lune from your browser to this iPhone">
          This iPhone gets its own passkey and becomes a second owner.
        </PairHeading>
        <ListGroup className="mt-7">
          <ListRow
            leading={
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-surface-2 text-muted">
                <Laptop className="size-5" aria-hidden />
              </span>
            }
            title={browser}
            subtitle="Asking to add this iPhone"
          />
          <ListRow leading={<Avatar name={claim.displayName ?? undefined} />} title={claim.displayName ?? "A Lune wallet"} subtitle={claim.displayName ? "Lune wallet" : "No name set"} />
        </ListGroup>
        <p className="mt-3 px-1 text-[13px] text-muted">Only continue if you just showed this QR in your own browser.</p>
      </div>
      <div className="space-y-3 pb-2">
        {add.isError && <PasskeyNotice error={add.error} failedTitle="That didn't go through" unchanged="Nothing was added." />}
        <FaceIdButton state={state} onPress={press} label="Add this iPhone with Face ID" doneLabel="Passkey created" disabled={secondsLeft === 0} />
        <p className="text-center font-mono text-[12px] text-muted tabular-nums" aria-live="off">
          Code expires in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
        </p>
      </div>
    </>
  );
}
