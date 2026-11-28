"use client";

import type { TxLink, WidgetAdapters } from "@lune/ui/chat";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useActivity } from "@/hooks/use-activity";
import { ApprovalWidget } from "./approval-widget";

/** "Details →" to the activity item for this signature, once the feed has it. */
const ActivityLink: TxLink = ({ signature, children }) => {
  const { data: activity } = useActivity();
  const id = activity?.find((item) => item.signature === signature)?.id;
  if (!id) return null;
  return (
    <Link href={`/activity/${id}`} className="inline-flex min-h-11 items-center gap-1 text-[14px] font-medium text-accent">
      {children}
      <ArrowRight className="size-4" aria-hidden />
    </Link>
  );
};

/** The PWA's side of the shared chat cards: passkey approvals and the activity screen. */
export const widgetAdapters: WidgetAdapters = { Approval: ApprovalWidget, TxLink: ActivityLink };
