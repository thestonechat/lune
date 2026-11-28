import type { Metadata } from "next";
import { LinkScreen } from "@/components/link/link-screen";

export const metadata: Metadata = { title: "Link a device" };

/** Opened from the QR a new device shows under "I already have Lune → Link this device", or from You → Link a device. */
export default function LinkPage() {
  return <LinkScreen />;
}
