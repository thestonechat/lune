import type { Approval, ApprovalKind, ApprovalStatus } from '@lune/core/contracts';
import { CircleX, Clock, OctagonX } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@lune/ui/chat';
import { cn } from '@/components/ui/cn';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Spinner } from '@/components/ui/Spinner';
import { SuccessCheck } from '@/components/ui/SuccessCheck';
import { approvalLine, isContactChange, movesFunds } from '@/components/wallet/approvalMeta';
import { softSpring } from '@/lib/motion';
import { useRouter } from '../../router';
import { useBaseMint } from '@/hooks/useAllowance';

export type DecidedStatus = Exclude<ApprovalStatus, 'pending'>;

const DONE: Record<ApprovalKind, string> = {
  payment: 'Sent',
  swap: 'Swap done',
  create_rule: 'Rule is live',
  update_allowance: 'Daily limit updated',
  add_contact_address: 'Contact saved',
  remove_contact_address: 'Contact removed',
  add_signer: 'Device added',
  remove_signer: 'Device removed',
};

function Tile({ tone, children }: { tone: 'muted' | 'danger'; children: ReactNode }) {
  return (
    <motion.span
      aria-hidden
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={softSpring}
      className={cn('flex size-14 items-center justify-center rounded-full [&_svg]:size-6', tone === 'danger' ? 'bg-danger/15 text-danger' : 'bg-surface-2 text-muted')}
    >
      {children}
    </motion.span>
  );
}

interface View {
  visual: ReactNode;
  title: string;
  body: ReactNode;
  glow?: 'ok' | 'danger';
}

function view(approval: Approval, status: DecidedStatus, base: string | null | undefined): View {
  const { payload } = approval;
  const line = approvalLine(payload, base);
  const nothing = movesFunds(payload) ? 'Nothing was sent' : 'Nothing changed';
  switch (status) {
    case 'executed':
      return { visual: <SuccessCheck />, title: DONE[payload.kind], body: <span className="text-ink">{line}</span>, glow: 'ok' };
    case 'approved':
      return { visual: <Spinner className="size-10 text-accent" />, title: isContactChange(payload) ? 'Saving…' : 'Signed', body: isContactChange(payload) ? line : 'Confirming on Solana…' };
    case 'rejected':
      // `error` says why when nobody here said no ("The device withdrew its request.").
      return { visual: <Tile tone="muted"><CircleX /></Tile>, title: nothing, body: approval.error ?? line };
    case 'expired':
      return { visual: <Tile tone="muted"><Clock /></Tile>, title: 'This request expired', body: `${nothing}. Ask Lune again if you still want it.` };
    case 'failed':
      // Contact saves fail with Lune's own sentence; transaction failures never show program errors.
      return isContactChange(payload)
        ? { visual: <Tile tone="danger"><OctagonX /></Tile>, title: "Couldn't save", body: approval.error ?? 'Nothing changed.', glow: 'danger' }
        : { visual: <Tile tone="danger"><OctagonX /></Tile>, title: 'Transaction failed', body: 'Nothing left your wallet.', glow: 'danger' };
  }
}

/** Result state after a decision (or when opening an already-decided request). Status shows as the card's glow. */
export function ApprovalOutcome({ approval, status }: { approval: Approval; status: DecidedStatus }) {
  const reset = useRouter((s) => s.reset);
  const heading = useRef<HTMLHeadingElement>(null);
  const { visual, title, body, glow } = view(approval, status, useBaseMint());

  useEffect(() => heading.current?.focus(), [status]);

  return (
    <>
      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4" role="status">
        <Card glow={glow} className="my-auto flex min-w-0 flex-col items-center px-5 py-8 text-center">
          {visual}
          <h2 ref={heading} tabIndex={-1} className="mt-5 max-w-full font-display text-[32px] leading-[1.05] tracking-[-0.01em] text-balance break-words outline-none">
            {title}
          </h2>
          <p className="mt-2 max-w-full text-sm text-pretty text-muted [overflow-wrap:anywhere]">{body}</p>
          {approval.explorerUrl && (
            <ExternalLink href={approval.explorerUrl} className="mt-4 text-[13px]">
              View on Solana Explorer
            </ExternalLink>
          )}
        </Card>
      </div>
      <div className="shrink-0 px-4 pb-4">
        <Button variant={status === 'executed' ? 'primary' : 'secondary'} size="lg" block onClick={() => reset()}>
          Back to Lune
        </Button>
      </div>
    </>
  );
}
