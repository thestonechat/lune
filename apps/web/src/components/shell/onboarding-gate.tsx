"use client";

import { CloudOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LuneMark } from "@/components/ui/lune-mark";
import { useUserApprovalsLive } from "@/hooks/use-approvals";
import { useMe } from "@/hooks/use-me";
import { isApiError } from "@/lib/api/client";

/**
 * The tabbed app is for signed-in owners: `unauthorized` from `/api/me` (no session, or no wallet yet) goes to
 * /welcome; any other failure offers a retry instead of a redirect. Covers the page while we find out.
 */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const { data: me, error, refetch, isFetching } = useMe();
  const router = useRouter();
  const signedOut = isApiError(error, "unauthorized");
  const failed = !!error && !signedOut;
  useUserApprovalsLive(signedOut ? undefined : me?.user.id);

  useEffect(() => {
    if (signedOut) router.replace("/welcome");
  }, [signedOut, router]);

  // Children always render (keeps the page in the prerendered shell); the overlay just covers them.
  return (
    <>
      {children}
      {(!me || signedOut) && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-bg" aria-busy={!failed} aria-label={failed ? undefined : "Loading Lune"}>
          {failed ? (
            <EmptyState
              icon={CloudOff}
              title="Can’t reach Lune"
              action={
                <Button block onClick={() => void refetch()} disabled={isFetching}>
                  Try again
                </Button>
              }
            >
              {error?.message}
            </EmptyState>
          ) : (
            <LuneMark className="size-14 animate-shimmer text-accent" />
          )}
        </div>
      )}
    </>
  );
}
