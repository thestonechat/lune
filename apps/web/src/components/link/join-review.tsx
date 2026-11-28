"use client";

import { Clock, KeyRound, Laptop, Smartphone } from "lucide-react";
import type { Join } from "@lune/core/contracts";
import { isApiError } from "@/lib/api/client";
import { formatRelative, formatTime, shortAddress } from "@/lib/format";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Notice } from "@/components/ui/notice";
import { ConfirmWithFaceId } from "@/components/approval/confirm-with-face-id";
import { NewDeviceWarning } from "@/components/approval/approval-warnings";
import { Skeleton } from "@/components/ui/skeleton";
import { PairHeading } from "@/components/pair/pair-shell";
import { PairProblem } from "@/components/pair/pair-problem";
import { useAcceptJoin, useJoin, useRejectJoin } from "@/hooks/use-join";

const kinds: Record<Join["device"]["kind"], { Icon: typeof Laptop; what: string }> = {
  owner_passkey: { Icon: Smartphone, what: "New passkey on a phone or browser" },
  owner_device: { Icon: Laptop, what: "Browser extension key" },
};

/**
 * An owner reviews a device that asked to join with a code. Scanned QR: two taps, "Approve this device" (accepts, which
 * opens the `add_signer` approval with its sign request ready) then Face ID. A typed code was accepted on submit
 * (link-code-entry.tsx), so only Face ID is left.
 */
export function JoinReview({ code }: { code: string }) {
  const { data: join, error, refetch } = useJoin(code);
  const accept = useAcceptJoin();
  const reject = useRejectJoin(code);

  if (isApiError(error, "expired")) return <PairProblem kind="join-expired" />;
  if (error) return <Failure message={error.message} onRetry={() => void refetch()} />;
  if (!join) return <Skeleton className="mt-10 h-80 rounded-card" />;

  const { Icon, what } = kinds[join.device.kind];
  const label = `“${join.device.label}”`;
  if (join.status === "completed") return <Settled title={`${label} can now use your wallet`} body="It's an owner now: it can approve with its own key." />;
  if (join.status === "rejected") {
    return join.cancelled ? <Settled title="Withdrawn" body="The device withdrew its request. Nothing was added to your wallet." /> : <Settled title="Rejected" body="Nothing was added to your wallet." />;
  }
  if (join.status === "expired") return <PairProblem kind="join-expired" />;

  const deciding = accept.isPending || reject.isPending;
  const failed = reject.error ? { title: "Couldn't reject", error: reject.error } : accept.error ? { title: "Couldn't approve", error: accept.error } : null;
  return (
    <>
      <div className="flex-1 pt-8 pb-6">
        <PairHeading title={`${label} wants to join your wallet`}>It would become an owner, with full control of your money.</PairHeading>
        <div className="mt-6">
          <NewDeviceWarning />
        </div>
        <ListGroup className="mt-4">
          <ListRow leading={<Avatar tone="muted"><Icon className="size-[45%] text-ink" aria-hidden /></Avatar>} title={label} subtitle={what} />
          <ListRow leading={<Avatar tone="muted"><Clock className="size-[45%] text-ink" aria-hidden /></Avatar>} title={`Asked ${formatRelative(join.createdAt)}`} subtitle={`At ${formatTime(join.createdAt)}`} />
          <ListRow
            leading={<Avatar tone="muted"><KeyRound className="size-[45%] text-ink" aria-hidden /></Avatar>}
            title={<span className="font-mono">{shortAddress(join.device.publicKey, 8)}</span>}
            subtitle="Its key. The new device can show the same one."
          />
        </ListGroup>
      </div>
      <div className="space-y-3 pb-2">
        {failed && (
          <Notice tone="danger" title={failed.title}>
            {failed.error.message}
          </Notice>
        )}
        {join.approvalId ? (
          <ConfirmWithFaceId approvalId={join.approvalId} label="Approve with Face ID" doneLabel="Approved" unchanged="Nothing was added." onDone={() => void refetch()} />
        ) : (
          <Button variant="secondary" size="lg" block disabled={deciding} onClick={() => accept.mutate(code)}>
            {accept.isPending ? "Opening…" : "Approve this device"}
          </Button>
        )}
        <Button variant="ghost" size="lg" block disabled={deciding} onClick={() => reject.mutate()}>
          {reject.isPending ? "Rejecting…" : "Reject"}
        </Button>
      </div>
    </>
  );
}

function Settled({ title, body }: { title: string; body: string }) {
  return (
    <>
      <div className="flex flex-1 flex-col justify-center pb-10" role="status">
        <PairHeading title={title}>{body}</PairHeading>
      </div>
      <div className="pb-2">
        <ButtonLink href="/" replace variant="secondary" size="lg" block>
          Open Lune
        </ButtonLink>
      </div>
    </>
  );
}

/** rate_limited and the rest: the server's words, and a retry. */
function Failure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <>
      <div className="flex flex-1 flex-col justify-center pb-10">
        <Notice tone="danger" title="Couldn't check this code">
          {message}
        </Notice>
      </div>
      <div className="pb-2">
        <Button variant="secondary" size="lg" block onClick={onRetry}>
          Try again
        </Button>
      </div>
    </>
  );
}
