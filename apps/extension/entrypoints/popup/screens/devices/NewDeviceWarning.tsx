import { Callout } from '@/components/ui/Callout';

/** Anyone can ask to join a wallet, and whoever is let in controls it: said wherever such a request can be approved. */
export function NewDeviceWarning() {
  return (
    <Callout tone="shield" title="Only approve if you started this yourself, just now, on your own device.">
      Whoever you approve gets full control of this wallet.
    </Callout>
  );
}
