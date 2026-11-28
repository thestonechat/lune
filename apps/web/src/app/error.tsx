"use client";

import { CloudOff } from "lucide-react";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Screen } from "@/components/ui/screen";

/** Last-resort boundary for any screen: calm copy, nothing about money is implied to have moved. */
export default function ErrorScreen({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Screen tabbed={false} className="flex min-h-dvh items-center">
      <EmptyState
        icon={CloudOff}
        title="Something went wrong"
        action={
          <div className="grid gap-2.5">
            <Button block onClick={retry}>
              Try again
            </Button>
            <ButtonLink href="/" variant="ghost" block>
              Back to Lune
            </ButtonLink>
          </div>
        }
      >
        This screen couldn&apos;t load. Nothing was sent from your wallet.
      </EmptyState>
    </Screen>
  );
}
