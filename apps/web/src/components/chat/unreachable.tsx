import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

/** The real agent didn't answer. Never falls back to the mock on its own: that would hide an outage. */
export function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="space-y-2">
      <Notice tone="warn" title="Lune's agent isn't reachable">
        Nothing was sent. Check your connection and try again.
        {process.env.NODE_ENV !== "production" && (
          <span className="mt-1.5 block font-mono text-[11px] uppercase tracking-[0.08em]">Dev: switch Chat to mock in the scenario switcher</span>
        )}
      </Notice>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        <RotateCcw className="size-4" aria-hidden />
        Try again
      </Button>
    </div>
  );
}
