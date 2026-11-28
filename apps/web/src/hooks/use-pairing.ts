"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "@/lib/api/client";
import type { PairingClaimOptions } from "@lune/core/contracts";
import type { PasskeyRegistration } from "@/lib/api/types";
import { deviceLabel } from "@/lib/owner-sign";
import { pairingQueries } from "@/lib/queries";
import { savePasskeyCredential, saveSession } from "@/lib/session";
import { writeTab } from "@/lib/tab-storage";
import { useTabValue } from "./use-tab-value";

/** What the phone keeps after claiming, so a reload keeps waiting (sessionStorage `lune.pair.<code>`). */
export type PairingClaim = { claimToken: string; credentialId: string; displayName: string | null; browser: string | null };

const storageKey = (code: string) => `lune.pair.${code}`;

/** The stored claim for this code; `undefined` until hydrated. */
export const useStoredClaim = (code: string) => useTabValue<PairingClaim>(storageKey(code));

export const usePairingClaim = (code: string, enabled: boolean) => useQuery({ ...pairingQueries.claim(code), enabled });

/**
 * Claim the code with this phone's new passkey. Pass `createPasskey(claim.options)` started inside the tap (iOS Safari:
 * the options come from the claim lookup on load). The browser then owner-signs `add_signer`.
 */
export function useClaimPairing(code: string, { displayName, browser }: PairingClaimOptions) {
  return useMutation({
    mutationFn: async (started: Promise<PasskeyRegistration>): Promise<PairingClaim> => {
      const registration = await started;
      const { claimToken } = await api.claimPairing({ code, label: deviceLabel(), registration });
      return { claimToken, credentialId: registration.id, displayName, browser };
    },
    onSuccess: (claim) => writeTab(storageKey(code), claim),
  });
}

/**
 * Polls until the extension decides; on "completed" the one-time session signs this phone in. The claim stays
 * stored, so a reload shows the same outcome (the status endpoint keeps answering, without the session).
 */
export function usePairingStatus(claim: PairingClaim | null | undefined) {
  const query = useQuery({ ...pairingQueries.status(claim?.claimToken ?? ""), enabled: !!claim });
  const session = query.data?.session;
  const credentialId = claim?.credentialId;

  useEffect(() => {
    if (!session || !credentialId) return;
    saveSession(session);
    savePasskeyCredential(credentialId);
  }, [session, credentialId]);

  return query;
}
