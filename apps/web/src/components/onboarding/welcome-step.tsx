"use client";

import { ScanFace } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AddToHomeHint } from "@/components/shell/add-to-home-hint";
import { Button, ButtonLink } from "@/components/ui/button";
import { LuneMark, Wordmark } from "@/components/ui/lune-mark";
import { useMe } from "@/hooks/use-me";
import { isApiError } from "@/lib/api/client";

/** First screen: create a wallet, or "I already have Lune" (sign in, or link this device to a wallet). */
export function WelcomeStep({ onStart, onExisting }: { onStart: () => void; onExisting: () => void }) {
  const { data, error } = useMe();
  // A session the server ended leaves the last `me` in the cache: that is not signed in.
  const me = isApiError(error, "unauthorized") ? undefined : data;
  const router = useRouter();

  // Already signed in on this device (`me` only answers with a session): nothing to set up here.
  useEffect(() => {
    if (me) router.replace("/");
  }, [me, router]);

  return (
    <>
      {/* Hero centred in the space above the actions, nudged up a little so it reads as the screen's focus. */}
      <div className="relative flex flex-1 flex-col items-center justify-center pt-12 pb-[12vh] text-center">
        <AddToHomeHint className="absolute top-2 right-0" />
        <span className="relative inline-flex size-24">
          <span aria-hidden className="absolute -inset-5 rounded-full bg-accent/20 blur-3xl" />
          <LuneMark className="relative size-24 text-accent" />
        </span>
        <h1 className="mt-7">
          <Wordmark className="text-[84px]" />
        </h1>
        <p className="mt-4 max-w-[17ch] font-display text-[30px] leading-[1.12] text-balance">The wallet you can safely hand to an AI.</p>
      </div>
      <div className="space-y-3 pb-2">
        {me ? (
          <>
            <ButtonLink href="/" replace variant="accent" size="lg" block>
              Go to wallet
            </ButtonLink>
            <p className="text-center text-[14px] text-muted">You already have a Lune wallet on this device.</p>
          </>
        ) : (
          <>
            <Button variant="accent" size="lg" block onClick={onStart}>
              <ScanFace className="size-6" aria-hidden />
              Create wallet with Face ID
            </Button>
            <Button variant="ghost" size="lg" block onClick={onExisting}>
              I already have Lune
            </Button>
          </>
        )}
      </div>
    </>
  );
}
