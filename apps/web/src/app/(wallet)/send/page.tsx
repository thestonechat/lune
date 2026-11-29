import { Fresh } from "@/components/ui/fresh";
import { SendScreen } from "@/components/wallet/send-screen";

export const metadata = { title: "Send" };

export default function SendPage() {
  return (
    <Fresh>
      <SendScreen />
    </Fresh>
  );
}
