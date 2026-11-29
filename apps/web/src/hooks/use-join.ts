"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api, isApiError, type PasskeyCreationOptions } from "@/lib/api/client";
import type { PasskeyRegistration } from "@/lib/api/types";
import { deviceLabel } from "@/lib/owner-sign";
import { currentPasskeySigner, renamePasskey } from "@/lib/passkey";
import { joinQueries, queryKeys } from "@/lib/queries";
import { savePasskeyCredential, saveSession } from "@/lib/session";
import { JOIN_TAB_KEY, writeTab, type StoredJoin } from "@/lib/tab-storage";

export type { StoredJoin };
import { useTabValue } from "./use-tab-value";

// ── New device: "I already have Lune" → Link this device ─────────────────────

export const useStoredJoin = () => useTabValue<StoredJoin>(JOIN_TAB_KEY);

/** Options are fetched while the screen shows, so Face ID can start inside the tap (lib/owner-sign.ts). */
export const useJoinOptions = (enabled: boolean) => useQuery({ ...joinQueries.options(), enabled });

/** Pass the options and `createPasskey(options)` started in the tap. The code to show comes back; the token is kept for polling. */
export function useCreateJoin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ options, registration: started }: { options: PasskeyCreationOptions; registration: Promise<PasskeyRegistration> }): Promise<StoredJoin> => {
      const registration = await started;
      const { code, url, joinToken, expiresAt } = await api.createJoin({ owner: { type: "passkey", registration }, label: deviceLabel() });
      const passkey = { rpId: options.rp.id ?? window.location.hostname, userId: options.user.id };
      return { code, url, joinToken, expiresAt, credentialId: registration.id, passkey };
    },
    onSuccess: (join) => writeTab(JOIN_TAB_KEY, join),
    // Either way the challenge is spent: the next try (or a "Start over") needs fresh options.
    onSettled: () => qc.resetQueries({ queryKey: queryKeys.join.options() }),
  });
}

/** Polls until an owner decides; "completed" carries this device's session, once. */
export function useJoinStatus(join: StoredJoin | null | undefined) {
  const query = useQuery({ ...joinQueries.status(join?.joinToken ?? ""), enabled: !!join });
  const session = query.data?.session;
  const walletName = query.data?.wallet?.displayName;

  useEffect(() => {
    if (!session || !join) return;
    saveSession(session);
    savePasskeyCredential(join.credentialId);
    if (walletName) renamePasskey(join.passkey, walletName);
  }, [session, join, walletName]);

  return query;
}

/**
 * "Cancel" / "Not my wallet": closes the request on the server, then forgets it. A gone request is just forgotten;
 * `conflict` = an owner already signed, so the poll is refreshed to bring this device's session.
 */
export function useCancelJoin(join: StoredJoin) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.cancelJoin(join.joinToken),
    onSuccess: () => writeTab(JOIN_TAB_KEY, null),
    onError: (error) => {
      if (isApiError(error, "expired") || isApiError(error, "not_found")) writeTab(JOIN_TAB_KEY, null);
      else if (isApiError(error, "conflict")) void qc.invalidateQueries({ queryKey: queryKeys.join.status(join.joinToken) });
    },
  });
}

// ── Owner: review a code, accept (opens the `add_signer` approval) or reject ──

export const useJoin = (code: string | null) => useQuery({ ...joinQueries.detail(code ?? ""), enabled: !!code });

/**
 * Accept with this device's passkey as signer: the answer carries the approval and its prepared sign request, seeded
 * where `useDecideApproval` reads them, so the next tap is Face ID itself.
 */
export function useAcceptJoin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api.acceptJoin(code, currentPasskeySigner()),
    onSuccess: ({ approval, sign, ...join }, code) => {
      qc.setQueryData(queryKeys.join.detail(code), join);
      qc.setQueryData(queryKeys.approvals.detail(approval.id), approval);
      if (sign) qc.setQueryData(queryKeys.ownerSign.prepare(approval.id), sign);
      void qc.invalidateQueries({ queryKey: queryKeys.approvals.all });
    },
  });
}

export function useRejectJoin(code: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.rejectJoin(code),
    onSuccess: (join) => {
      qc.setQueryData(queryKeys.join.detail(code), join);
      void qc.invalidateQueries({ queryKey: queryKeys.approvals.all });
    },
  });
}
