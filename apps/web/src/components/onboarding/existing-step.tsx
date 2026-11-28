"use client";

import { Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PasskeyNotice } from "@/components/approval/passkey-notice";
import { useCreateJoin, useJoinOptions, useStoredJoin } from "@/hooks/use-join";
import { createPasskey } from "@/lib/passkey";
import { JoinWaiting } from "./join-waiting";
import { PasskeySignIn } from "./passkey-sign-in";

/**
 * "I already have Lune". First a passkey sign-in (this device, iCloud Keychain, or a nearby phone via the browser's QR).
 * Without one, link this device: it makes its own passkey and shows a code that a device with the wallet approves.
 */
export function ExistingStep() {
  const router = useRouter();
  const [join, setJoin] = useStoredJoin();
  const options = useJoinOptions(join === null);
  const create = useCreateJoin();
  const error = create.error ?? options.error;

  if (join) return <JoinWaiting join={join} onRestart={() => setJoin(null)} />;

  // Face ID starts inside the tap, with options loaded with this screen.
  const link = () => options.data && create.mutate({ options: options.data, registration: createPasskey(options.data) });

  return (
    <>
      <div className="flex flex-1 flex-col pt-8 pb-6">
        <h1 className="font-display text-[38px] leading-[1.05] tracking-[-0.015em] text-balance">Welcome back.</h1>
        <p className="mt-2 text-[15px] text-muted text-pretty">Sign in with your Lune passkey. It may already be here through iCloud Keychain, or you can use your phone nearby.</p>
        <div className="mt-6 space-y-3">
          <PasskeySignIn onSignedIn={() => router.replace("/")} />
        </div>

        <Card className="mt-8 px-4 py-4">
          <p className="flex items-center gap-2 text-[15px] font-medium">
            <Link2 className="size-5 text-accent" aria-hidden />
            No passkey here?
          </p>
          <p className="mt-1 text-[14px] leading-snug text-muted text-pretty">
            Link this device instead. It makes its own passkey, then your phone or browser with Lune approves it.
          </p>
          <div className="mt-4 space-y-3">
            {error && <PasskeyNotice error={error} failedTitle="Couldn't link this device" unchanged="Nothing was created." />}
            <Button variant="secondary" size="lg" block onClick={link} disabled={!options.data || options.isFetching || create.isPending}>
              {create.isPending ? "Creating passkey…" : "Link this device"}
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}
