"use client";

import { RotateCw, SearchX } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useApproval } from "@/hooks/use-approvals";
import { useRouteParam } from "@/hooks/use-route-param";
import { ApiError } from "@/lib/api/errors";
import { Button, ButtonLink } from "@/components/ui/button";
import { ApprovalOutcome, OutcomeView } from "./approval-outcome";
import { ApprovalReview } from "./approval-review";
import { ApprovalShell, ApprovalSkeletonBody } from "./approval-shell";

export function ApprovalScreen() {
  const id = useRouteParam("id");
  const { data: approval, error, refetch, isRefetching } = useApproval(id);

  // Only a request that was live here celebrates when it executes, not one opened after the fact.
  const [sawLive, setSawLive] = useState(false);
  if (!sawLive && (approval?.status === "pending" || approval?.status === "approved")) setSawLive(true);

  const view = approval ? (approval.status === "pending" ? "review" : `done-${approval.status}`) : error ? "error" : "loading";

  return (
    <ApprovalShell>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          className="flex flex-1 flex-col"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: "easeOut" } }}
          exit={{ opacity: 0, transition: { duration: 0.18, delay: view === "review" ? 0.35 : 0 } }}
        >
          {approval ? (
            approval.status === "pending" ? (
              <ApprovalReview approval={approval} />
            ) : (
              <ApprovalOutcome approval={approval} celebrate={sawLive} />
            )
          ) : error instanceof ApiError && error.code === "not_found" ? (
            <OutcomeView tone="muted" icon={SearchX} title="We can't find this request" action={<ButtonLink href="/" size="lg" block>Back to Lune</ButtonLink>}>
              The link may be wrong. Nothing was sent.
            </OutcomeView>
          ) : error ? (
            <OutcomeView
              tone="danger"
              icon={RotateCw}
              title="Couldn't load this request"
              action={
                <Button size="lg" block onClick={() => void refetch()} disabled={isRefetching}>
                  Try again
                </Button>
              }
            >
              {error.message}
            </OutcomeView>
          ) : (
            <ApprovalSkeletonBody />
          )}
        </motion.div>
      </AnimatePresence>
    </ApprovalShell>
  );
}
