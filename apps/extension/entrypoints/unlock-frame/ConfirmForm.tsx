import { useQuery } from '@tanstack/react-query';
import { Check, ShieldCheck } from 'lucide-react';
import type { FormEvent } from 'react';
import { AddressText } from '@/components/ui/AddressText';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { OwnerProofField } from '@/components/wallet/OwnerProofField';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { useOwnerProof, type OwnerProofState } from '@/hooks/useOwnerProof';
import { MessageError, send } from '@/lib/messaging';
import { contactSaveKeys } from '@/lib/queries';

/**
 * Whose address is being saved, then password or Touch ID → owner signature on that one pending contact save (the
 * background re-checks the proof and only accepts contact saves from this page). The name and address are stated
 * here, in Lune's own origin: whatever the web page shows around this frame can be covered or faked. Confirming also
 * unlocks Lune if it was locked, and lets further saves from this tab and site through for 5 minutes.
 *
 * Every state has the same height (ConfirmPanel's FRAME_HEIGHT): the frame can't tell the page its size. So the
 * field's block is as tall as its tallest state (the Touch ID note, two lines at this width), and messages and the
 * way back to Touch ID share one line below it.
 */
export function ConfirmForm({ approvalId }: { approvalId: string }) {
  const proof = useOwnerProof();
  const save = useQuery({ queryKey: contactSaveKeys.detail(approvalId), queryFn: () => send({ type: 'contacts.saveStatus', approvalId }) });
  const { approve } = useDecideApproval(approvalId);
  const refused =
    approve.error instanceof MessageError && approve.error.code === 'wrong_password' ? 'That password is not right.' : (approve.error?.message ?? null);
  const message = proof.touchIdError ?? refused;
  // The field itself never grows: its messages and its "Use Touch ID" are shown on the line below instead.
  const field: OwnerProofState = { ...proof, available: false, touchIdError: null };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!save.data || approve.isPending || approve.isSuccess) return;
    const given = await proof.get();
    if (given) approve.mutate(given, { onError: proof.clear });
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="grid grid-cols-1 gap-3">
      <div className="flex h-5 items-center justify-between gap-3 px-0.5">
        {save.data ? (
          <>
            <span className="min-w-0 truncate text-[14px] font-medium">{save.data.contactName}</span>
            <AddressText address={save.data.address} variant="short" className="shrink-0" />
          </>
        ) : save.isError ? (
          <span className="truncate text-[13px] text-danger" role="alert">
            Lune couldn’t load this save. Close it and try again.
          </span>
        ) : (
          <Skeleton className="h-4 w-full" />
        )}
      </div>
      <div className="grid grid-cols-1 gap-1.5">
        <div className="grid min-h-14 grid-cols-1 content-center">
          <OwnerProofField proof={field} label="Lune password" autoFocus disabled={approve.isSuccess} error={null} />
        </div>
        <div className="flex h-[18px] items-center justify-between gap-3 px-0.5 text-[12px]">
          <p className={cn('min-w-0 truncate', message ? 'text-danger' : 'text-muted')} role={message ? 'alert' : undefined}>
            {message ?? 'Only you can add contacts.'}
          </p>
          {proof.available && !proof.touchId && (
            <button type="button" className="shrink-0 font-medium text-accent hover:text-accent-strong" onClick={() => proof.choose('touchId')} disabled={approve.isSuccess}>
              Use Touch ID
            </button>
          )}
        </div>
      </div>
      <Button
        type="submit"
        block
        loading={approve.isPending}
        disabled={!save.data || !proof.ready || approve.isSuccess}
        icon={approve.isSuccess ? <Check className="size-4" /> : <ShieldCheck className="size-4" />}
      >
        {approve.isSuccess ? 'Confirmed' : approve.isPending ? 'Confirming…' : 'Confirm & save'}
      </Button>
    </form>
  );
}
