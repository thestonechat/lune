import { Button } from '@/components/ui/Button';
import { CardShell, type CloseReason } from './CardShell';
import { saveLayoutId } from './SelectionChip';
import type { CardRequest } from './store';

interface NotAddressCardProps {
  request: CardRequest;
  host: Node | null;
  onClose: (reason?: CloseReason) => void;
}

/** Context menu "Save address to Lune…" on a selection with no Solana address in it. */
export function NotAddressCard({ request, host, onClose }: NotAddressCardProps) {
  return (
    <CardShell range={request.range} host={host} onClose={onClose} closable focusKey="invalid" fromChip={!!request.fromChip} layoutId={saveLayoutId(null)}>
      <div className="grid gap-1">
        <p className="text-[15px] leading-5 font-medium">No Solana address here</p>
        <p className="line-clamp-3 text-[13px] leading-5 [overflow-wrap:anywhere] text-muted">“{request.text}”</p>
      </div>
      <Button block onClick={() => onClose()} data-autofocus>
        Close
      </Button>
    </CardShell>
  );
}
