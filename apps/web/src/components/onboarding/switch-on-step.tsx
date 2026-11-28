"use client";

import { useRouter } from "next/navigation";
import type { Approval } from "@/lib/api/types";
import { approvalAmount } from "@/lib/describe";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { FaceIdButton } from "@/components/ui/face-id-button";
import { useDecideApproval } from "@/hooks/use-approvals";
import { PasskeyNotice } from "@/components/approval/passkey-notice";
import { FaceGlyph } from "./passkey-step";

/**
 * The wallet exists; the AI has no power until the owner signs its first daily limit onto the account
 * (the `update_allowance` approval onboarding returned). Second Face ID. Skipping leaves it pending on Home.
 */
export function SwitchOnStep({ approval, onDone }: { approval: Approval; onDone: () => void }) {
  const router = useRouter();
  const decide = useDecideApproval(approval.id);
  const amount = approvalAmount(approval);
  const limit = amount ? `${formatMoney(amount)}/day` : "daily";
  const state = decide.isPending ? "scanning" : decide.isSuccess ? "done" : "idle";

  const press = () => decide.approve({ onSuccess: () => window.setTimeout(onDone, 650) });

  return (
    <>
      <div className="flex flex-1 flex-col pt-8 pb-6">
        <FaceGlyph state={state} />
        <h1 className="mt-6 font-display text-[38px] leading-[1.05] tracking-[-0.015em] text-balance">Switch Lune on</h1>
        <p className="mt-2 text-[15px] text-muted text-pretty">
          Confirm Lune&apos;s {limit} limit. It&apos;s saved on Solana, so Lune can never spend more.
        </p>
      </div>
      <div className="space-y-3 pb-2">
        {decide.error && <PasskeyNotice error={decide.error} failedTitle="Couldn't switch Lune on" unchanged="Your wallet is ready; the AI stays off for now." />}
        <FaceIdButton state={state} onPress={press} label="Confirm with Face ID" doneLabel="Lune is on" disabled={!decide.ready} />
        {decide.error && (
          <Button variant="ghost" size="lg" block onClick={() => router.replace("/")}>
            Skip for now
          </Button>
        )}
      </div>
    </>
  );
}
