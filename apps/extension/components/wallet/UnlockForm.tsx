import { LockKeyhole } from 'lucide-react';
import { useAnimate, useReducedMotion } from 'motion/react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { useOwnerProof } from '@/hooks/useOwnerProof';
import { useUnlock } from '@/hooks/useVault';
import { OwnerProofField } from './OwnerProofField';
import { MessageError } from '@/lib/messaging';

/** Password or Touch ID → unlock; a wrong password shakes the form. Shared by the popup lock screen, the side panel and the in-page unlock frame. */
export function UnlockForm({ onUnlocked, compact = false }: { onUnlocked?: () => void; compact?: boolean }) {
  const proof = useOwnerProof();
  const unlock = useUnlock();
  const [scope, animate] = useAnimate<HTMLFormElement>();
  const reduceMotion = useReducedMotion();
  const error =
    unlock.error instanceof MessageError && unlock.error.code === 'wrong_password' ? 'That password is not right. Try again.' : unlock.error ? unlock.error.message : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const given = await proof.get();
    if (!given) return;
    unlock.mutate(given, {
      onSuccess: () => onUnlocked?.(),
      onError: () => {
        proof.clear();
        if (!reduceMotion) void animate(scope.current, { x: [0, -8, 7, -4, 2, 0] }, { duration: 0.36, ease: 'easeOut' });
      },
    });
  };

  return (
    <form ref={scope} onSubmit={(e) => void submit(e)} className="grid grid-cols-1 gap-3">
      <OwnerProofField proof={proof} hideLabel={compact} autoFocus error={error} />
      <Button type="submit" size={compact ? 'md' : 'lg'} block loading={unlock.isPending} disabled={!proof.ready} icon={<LockKeyhole className="size-4" />}>
        {unlock.isPending ? 'Unlocking…' : 'Unlock'}
      </Button>
    </form>
  );
}
