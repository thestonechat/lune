import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { send } from '@/lib/messaging';
import { vaultKeys } from '@/lib/queries';
import type { OwnerProof } from '@/lib/vault/vault';
import { describeTouchIdError, touchIdProof } from '@/lib/webauthn';
import { useVaultStatus } from './useVault';

/**
 * How a confirmation form gets the owner's proof: Touch ID when it's set up (the password stays one tap away), else
 * the typed password. `get()` runs Touch ID on submit — call it straight from the user's click.
 */
export function useOwnerProof() {
  const enrolled = useVaultStatus().data?.touchId === true;
  // Asked again by every form (Touch ID may have been set up or removed in another page since).
  const request = useQuery({ queryKey: vaultKeys.touchId, queryFn: () => send({ type: 'touchId.request' }), enabled: enrolled, staleTime: Infinity, refetchOnMount: 'always' });
  const [password, setPassword] = useState('');
  const [preferPassword, setPreferPassword] = useState(false);
  const [touchIdError, setTouchIdError] = useState<string | null>(null);

  const touchIdRequest = enrolled ? (request.data ?? null) : null;
  const touchId = touchIdRequest !== null && !preferPassword;

  /** The proof to send, or null (nothing typed, Touch ID cancelled — the reason is in `touchIdError`). */
  const get = useCallback(async (): Promise<OwnerProof | null> => {
    if (!touchIdRequest || preferPassword) return password ? { password } : null;
    setTouchIdError(null);
    try {
      return await touchIdProof(touchIdRequest);
    } catch (error) {
      setTouchIdError(describeTouchIdError(error));
      return null;
    }
  }, [password, preferPassword, touchIdRequest]);

  const choose = useCallback((method: 'password' | 'touchId') => {
    setPreferPassword(method === 'password');
    setTouchIdError(null);
  }, []);

  return {
    password,
    setPassword,
    /** Touch ID is set up, so the form can offer it. */
    available: touchIdRequest !== null,
    /** Submitting asks Touch ID (else the password). */
    touchId,
    ready: touchId || password.length > 0,
    touchIdError,
    get,
    choose,
    clear: () => setPassword(''),
  };
}

export type OwnerProofState = ReturnType<typeof useOwnerProof>;
