"use client";

import { ScanFace } from "lucide-react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { PasskeyNotice } from "@/components/approval/passkey-notice";
import { useLogin, useLoginOptions } from "@/hooks/use-me";
import { assertPasskey } from "@/lib/passkey";

/**
 * Face ID with any Lune passkey: one on this device, synced by iCloud Keychain, or a nearby phone through the browser's
 * own QR. Options load with the button so Face ID starts inside the tap (lib/owner-sign.ts). Mount only when signed out.
 */
export function PasskeySignIn({ onSignedIn, variant = "accent" }: { onSignedIn: () => void; variant?: ButtonVariant }) {
  const options = useLoginOptions(true);
  const login = useLogin();
  const error = login.error ?? options.error;
  const signIn = () => options.data && login.mutate(assertPasskey(options.data), { onSuccess: onSignedIn });

  return (
    <>
      {error && <PasskeyNotice error={error} failedTitle="Couldn't sign in" unchanged="You're still signed out." />}
      <Button variant={variant} size="lg" block onClick={signIn} disabled={!options.data || options.isFetching || login.isPending || login.isSuccess}>
        <ScanFace className="size-6" aria-hidden />
        {login.isPending ? "Signing in…" : "Sign in with Face ID"}
      </Button>
    </>
  );
}
