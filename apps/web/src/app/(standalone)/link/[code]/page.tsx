import type { Metadata } from "next";
import { Suspense } from "react";
import { LinkScreen } from "@/components/link/link-screen";
import { PairSkeleton } from "@/components/pair/pair-shell";

export const metadata: Metadata = { title: "Link a device" };

/** Opened from the QR a new device shows under "I already have Lune → Link this device", or from You → Link a device. */
export default function LinkPage({ params }: PageProps<"/link/[code]">) {
  return (
    <Suspense fallback={<PairSkeleton eyebrow="Link a device" />}>
      <LinkScreen params={params} />
    </Suspense>
  );
}
