import type { Join } from '@lune/core/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { ApiRequestError } from '@/lib/api/http';
import { MessageError, send } from '@/lib/messaging';
import { serverDomains } from '@/lib/queries';
import type { OwnerProof } from '@/lib/vault/vault';

const USED_UP = 'This code has expired or was already used.';
const WITHDRAWN = 'The device withdrew its request.';
const BY_CODE: Partial<Record<string, string>> = {
  conflict: 'This request was already approved or declined.',
  expired: USED_UP,
  not_found: USED_UP,
  rate_limited: 'Too many tries. Wait a minute and try again.',
  wrong_password: 'That password is not right.',
};
/** pending = nobody decided yet · claimed = accepted, the signature is still missing (e.g. a retry after a failed send). */
const OPEN: ReadonlySet<Join['status']> = new Set(['pending', 'claimed']);

/** Server answers (straight from the API, or relayed by the background) in calm words; anything else as it came. */
export function describeJoinError(error: Error): string {
  const code = error instanceof ApiRequestError || error instanceof MessageError ? error.code : null;
  return (code && BY_CODE[code]) || error.message;
}

/** Owner device: who is asking to join with this code. A code nobody can approve any more reads as an error. */
export function useJoinLookup() {
  const lookup = useMutation({ mutationFn: (code: string) => api.getJoin(code) });
  const open = !!lookup.data && OPEN.has(lookup.data.status);
  return {
    join: open ? lookup.data! : null,
    code: lookup.variables ?? null,
    error: lookup.data && !open ? (lookup.data.cancelled ? WITHDRAWN : USED_UP) : lookup.error ? describeJoinError(lookup.error) : null,
    loading: lookup.isPending,
    find: (code: string) => lookup.mutate(code),
    reset: lookup.reset,
  };
}

/** Accept the code and owner-sign the new key onto the wallet (the background re-checks the password / Touch ID). */
export function useApproveJoin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ code, proof }: { code: string; proof: OwnerProof }) => {
      const approval = await send({ type: 'join.approve', code, proof });
      if (approval.status === 'failed') throw new Error("Couldn't add this device. Try again.");
      return approval;
    },
    // The wallet's signers and the approvals list changed.
    onSettled: () => Promise.all(serverDomains.map((key) => client.invalidateQueries({ queryKey: key }))),
  });
}

export function useRejectJoin() {
  return useMutation({ mutationFn: (code: string) => api.rejectJoin(code) });
}
