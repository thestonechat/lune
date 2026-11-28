import type { Metadata } from "next";
import { PairScreen } from "@/components/pair/pair-screen";

export const metadata: Metadata = { title: "Add to phone" };

/** Opened from the QR the browser extension shows under "Add to phone". */
export default function PairPage() {
  return <PairScreen />;
}
