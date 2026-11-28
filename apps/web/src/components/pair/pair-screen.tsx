"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { isApiError } from "@/lib/api/client";
import type { PairingStatus } from "@/lib/api/types";
import { usePairingClaim, usePairingStatus, useStoredClaim } from "@/hooks/use-pairing";
import { useRouteParam } from "@/hooks/use-route-param";
import { PairProblem } from "./pair-problem";
import { PairReady } from "./pair-ready";
import { PairShell, PairSkeleton } from "./pair-shell";
import { PairCompleted, PairWaiting } from "./pair-status";

/**
 * Phone side of the extension's "Add to phone" QR: `${APP_URL}/pair/<code>`.
 * loading → ready → (Face ID, claim) → waiting for the extension → completed | rejected | expired.
 * The claim lives in sessionStorage, so a reload after Face ID keeps waiting instead of claiming again.
 */
export function PairScreen() {
  const code = useRouteParam("code");
  const [claim, setClaim] = useStoredClaim(code);
  const [timedOut, setTimedOut] = useState(false);
  const start = usePairingClaim(code, claim === null && !timedOut);
  const progress = usePairingStatus(claim);
  const forgotten = isApiError(progress.error, "not_found");

  // The server no longer knows this claim: forget it and ask about the code again (a spent code answers `expired`).
  useEffect(() => {
    if (forgotten) setClaim(null);
  }, [forgotten, setClaim]);

  const view = claim
    ? progressView(progress.data?.status, progress.error)
    : timedOut || isApiError(start.error, "expired")
      ? "expired"
      : start.error
        ? "error"
        : start.data && "ready";

  if (claim === undefined || !view) return <PairSkeleton />;
  return (
    <PairShell>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          className="flex flex-1 flex-col"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: "easeOut" } }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
        >
          {view === "ready" && start.data && <PairReady code={code} claim={start.data} onExpired={() => setTimedOut(true)} onFailed={() => void start.refetch()} />}
          {view === "waiting" && <PairWaiting browser={claim?.browser ?? null} />}
          {view === "completed" && <PairCompleted browser={claim?.browser ?? null} />}
          {(view === "expired" || view === "rejected") && <PairProblem kind={view} />}
          {view === "error" && <PairProblem kind="error" onRetry={() => void (claim ? progress.refetch() : start.refetch())} />}
        </motion.div>
      </AnimatePresence>
    </PairShell>
  );
}

/** After the claim. */
function progressView(status: PairingStatus | undefined, error: Error | null) {
  if (isApiError(error, "not_found")) return null;
  if (status === "expired" || isApiError(error, "expired")) return "expired";
  if (status === "rejected") return "rejected";
  if (error) return "error";
  return status === "completed" ? "completed" : "waiting";
}
