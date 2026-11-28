import type { Metadata } from "next";
import { Suspense } from "react";
import { PairScreen } from "@/components/pair/pair-screen";
import { PairSkeleton } from "@/components/pair/pair-shell";

export const metadata: Metadata = { title: "Add to phone" };

/** Opened from the QR the browser extension shows under "Add to phone". */
export default function PairPage({ params }: PageProps<"/pair/[code]">) {
  return (
    <Suspense fallback={<PairSkeleton />}>
      <PairScreen params={params} />
    </Suspense>
  );
}
