import { Fresh } from "@/components/ui/fresh";
import type { Metadata } from "next";
import { LinkCodeEntry } from "@/components/link/link-code-entry";

export const metadata: Metadata = { title: "Link a device" };

/** You → Link a device: type the new device's code. */
export default function LinkCodePage() {
  return (
    <Fresh>
      <LinkCodeEntry />
    </Fresh>
  );
}
