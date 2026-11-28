import { LockKeyhole } from 'lucide-react';
import { useAnimate, useReducedMotion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { PasswordField } from '@/components/ui/TextField';
import { useUnlock } from '@/hooks/useVault';
import { MessageError } from '@/lib/messaging';

/** Password → unlock; a wrong password shakes the form. Shared by the popup lock screen, the side panel and the in-page unlock frame. */
export function UnlockForm({ onUnlocked, compact = false }: { onUnlocked?: () => void; compact?: boolean }) {
  const [password, setPassword] = useState('');
  const unlock = useUnlock();
  const [scope, animate] = useAnimate<HTMLFormElement>();
  const reduceMotion = useReducedMotion();
  const error =
    unlock.error instanceof MessageError && unlock.error.code === 'wrong_password' ? 'That password is not right. Try again.' : unlock.error ? unlock.error.message : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!password) return;
    unlock.mutate(password, {
      onSuccess: () => onUnlocked?.(),
      onError: () => {
        setPassword('');
        if (!reduceMotion) void animate(scope.current, { x: [0, -8, 7, -4, 2, 0] }, { duration: 0.36, ease: 'easeOut' });
      },
    });
  };

  return (
    <form ref={scope} onSubmit={submit} className="grid grid-cols-1 gap-3">
      <PasswordField
        label="Password"
        hideLabel={compact}
        placeholder="Your Lune password"
        autoComplete="current-password"
        autoFocus
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={error}
      />
      <Button type="submit" size={compact ? 'md' : 'lg'} block loading={unlock.isPending} disabled={!password} icon={<LockKeyhole className="size-4" />}>
        {unlock.isPending ? 'Unlocking…' : 'Unlock'}
      </Button>
    </form>
  );
}
