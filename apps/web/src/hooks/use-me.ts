"use client";

import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseUnits } from "@lune/core/contracts";
import { api } from "@/lib/api/client";
import type { PasskeyAssertion, PasskeyRegistration, Token } from "@/lib/api/types";
import { deviceLabel } from "@/lib/owner-sign";
import { meQueries, queryKeys } from "@/lib/queries";
import { savePasskeyCredential, saveSession } from "@/lib/session";

export const useMe = () => useQuery(meQueries.detail());

/**
 * WebAuthn options fetched BEFORE the Face ID tap (iOS Safari, see lib/owner-sign.ts). Server challenges last 5 minutes,
 * so options go stale after 4: refreshed on an interval while visible, and on return to the app (focus / PWA resume)
 * after sitting idle. `gcTime: 0` makes a remount (e.g. after a spent challenge) fetch new ones.
 */
const optionsQuery = { gcTime: 0, staleTime: 240_000, refetchInterval: 240_000, refetchOnWindowFocus: true, retry: false } as const;

/** The owner key made during onboarding, and the token its daily limit is counted in. */
export type NewOwner = { displayName: string; registration: PasskeyRegistration; token: Token };

/** Registration options for the name the user submitted (null = not yet). */
export const usePasskeyOptions = (displayName: string | null) =>
  useQuery({ ...optionsQuery, queryKey: ["passkey-options", "register", displayName], queryFn: displayName ? () => api.onboardingPasskeyOptions(displayName) : skipToken });

/** Sign-in options, fetched while the sign-in path is on screen. */
export const useLoginOptions = (enabled: boolean) => useQuery({ ...optionsQuery, queryKey: ["passkey-options", "login"], queryFn: () => api.loginPasskeyOptions(), enabled });

/** Onboarding step 1: this device's passkey becomes the wallet's owner key. Pass `createPasskey(options)` started in the tap. */
export const useCreatePasskey = () => useMutation({ mutationFn: (registration: Promise<PasskeyRegistration>) => registration });

/**
 * Onboarding step 2: create the wallet, owned by that passkey, and sign this device in. The response's `approval`
 * (the AI's first allowance, tUSD per day) still needs the owner's signature to switch the AI on.
 */
export function useOnboard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ displayName, perDay, registration, token }: NewOwner & { perDay: number }) => {
      const response = await api.onboard({
        displayName,
        owner: { type: "passkey", registration },
        label: deviceLabel(),
        periodLimit: parseUnits(String(perDay), token.decimals).toString(),
      });
      saveSession(response.session);
      savePasskeyCredential(registration.id);
      return response;
    },
    onSuccess: ({ me }) => qc.setQueryData(queryKeys.me.all, me),
  });
}

/** Returning user on a new browser: Face ID with any Lune passkey → session. Pass `assertPasskey(options)` started in the tap. */
export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (started: Promise<PasskeyAssertion>) => {
      const assertion = await started;
      saveSession(await api.login(assertion));
      savePasskeyCredential(assertion.id);
    },
    // Everything cached so far belonged to "signed out".
    onSuccess: () => qc.resetQueries(),
    // The server may have spent the challenge: sign-in needs fresh options.
    onError: () => qc.resetQueries({ queryKey: ["passkey-options", "login"] }),
  });
}
