"use client";

import { use } from "react";
import { joinCodeSchema } from "@lune/core/contracts";
import { isApiError } from "@/lib/api/client";
import { Skeleton } from "@/components/ui/skeleton";
import { PasskeySignIn } from "@/components/onboarding/passkey-sign-in";
import { PairHeading, PairShell } from "@/components/pair/pair-shell";
import { PairProblem } from "@/components/pair/pair-problem";
import { useMe } from "@/hooks/use-me";
import { JoinReview } from "./join-review";

/**
 * `/link/<code>`: an owner lets a new device in. Scanning the QR opens Safari, not the installed app, so a visitor
 * without a session signs in with their passkey first, then reviews the request.
 */
export function LinkScreen({ params }: { params: Promise<{ code: string }> }) {
  const parsed = joinCodeSchema.safeParse(decodeURIComponent(use(params).code));
  const { data: me, error } = useMe();
  const signedOut = isApiError(error, "unauthorized");

  return (
    <PairShell eyebrow="Link a device">
      {!parsed.success ? (
        <PairProblem kind="join-expired" />
      ) : me ? (
        <JoinReview code={parsed.data} />
      ) : signedOut ? (
        <>
          <div className="flex-1 pt-10 pb-6">
            <PairHeading title="Sign in to review this request">A new device asked to join a Lune wallet. Sign in with the passkey of yours to see who is asking.</PairHeading>
          </div>
          <div className="space-y-3 pb-2">
            {/* useLogin refetches `me` on success, which brings up the review. */}
            <PasskeySignIn onSignedIn={() => {}} />
          </div>
        </>
      ) : (
        <Skeleton className="mt-10 h-80 rounded-card" />
      )}
    </PairShell>
  );
}
