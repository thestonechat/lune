import { Fresh } from "@/components/ui/fresh";
import { SwapScreen } from "@/components/wallet/swap-screen";

export const metadata = { title: "Swap" };

export default function SwapPage() {
  return (
    <Fresh>
      <SwapScreen />
    </Fresh>
  );
}
