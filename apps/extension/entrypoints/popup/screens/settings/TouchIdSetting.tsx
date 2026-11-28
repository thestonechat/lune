import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fingerprint } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { PasswordField } from '@/components/ui/TextField';
import { useVaultStatus, vaultKeys } from '@/hooks/useVault';
import { MessageError, send } from '@/lib/messaging';
import type { VaultStatus } from '@/lib/vault/vault';
import { describeTouchIdError, enrollTouchId } from '@/lib/webauthn';

/** Whether this device has a platform authenticator that can do PRF (false = unknown or no). */
async function touchIdSupported(): Promise<boolean> {
  if (!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) return false;
  const capabilities = await PublicKeyCredential.getClientCapabilities?.();
  return capabilities?.['extension:prf'] !== false;
}

function useTouchIdChange() {
  const client = useQueryClient();
  const settle = (status: VaultStatus) => {
    client.setQueryData(vaultKeys.status, status);
    return client.invalidateQueries({ queryKey: vaultKeys.touchId });
  };
  return {
    enroll: useMutation({ mutationFn: enrollTouchId, onSuccess: settle }),
    disable: useMutation({ mutationFn: () => send({ type: 'touchId.disable' }), onSuccess: settle }),
  };
}

/** Settings → Security: Touch ID in place of the password (opt-in; the password always still works). */
export function TouchIdSetting() {
  const enrolled = useVaultStatus().data?.touchId === true;
  const supported = useQuery({ queryKey: ['touch-id-supported'], queryFn: touchIdSupported, staleTime: Infinity });
  const { enroll, disable } = useTouchIdChange();
  const [open, setOpen] = useState(false);
  const unsupported = supported.data === false && !enrolled;

  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent [&_svg]:size-[18px]" aria-hidden>
        <Fingerprint />
      </span>
      <span className="grid min-w-0 flex-1 grid-cols-1 gap-0.5">
        <span className="text-[14px] font-medium">Touch ID</span>
        <span className="text-[13px] text-muted">
          {enrolled ? 'Confirms instead of your password' : unsupported ? 'Not available on this device' : 'Confirm with your fingerprint'}
        </span>
      </span>
      {enrolled ? (
        <Button variant="secondary" size="sm" loading={disable.isPending} onClick={() => disable.mutate()}>
          Turn off
        </Button>
      ) : (
        <Button variant="secondary" size="sm" disabled={unsupported || supported.isPending} onClick={() => setOpen(true)}>
          Set up
        </Button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Set up Touch ID" description="Your password once, then your fingerprint. The password keeps working.">
        {open && <EnrollForm enroll={enroll} onDone={() => setOpen(false)} />}
      </Sheet>
    </div>
  );
}

function EnrollForm({ enroll, onDone }: { enroll: ReturnType<typeof useTouchIdChange>['enroll']; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const error =
    enroll.error instanceof MessageError ? (enroll.error.code === 'wrong_password' ? 'That password is not right.' : enroll.error.message) : enroll.error ? describeTouchIdError(enroll.error) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (password) enroll.mutate(password, { onSuccess: onDone, onError: () => setPassword('') });
  };

  return (
    <form onSubmit={submit} className="grid gap-3">
      <PasswordField label="Password" hideLabel autoFocus autoComplete="current-password" placeholder="Your Lune password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} />
      <Button type="submit" size="lg" block loading={enroll.isPending} disabled={!password} icon={<Fingerprint className="size-4" />}>
        {enroll.isPending ? 'Waiting for Touch ID…' : 'Set up Touch ID'}
      </Button>
    </form>
  );
}
