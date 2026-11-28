import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CardShell } from './CardShell';
import type { CardRequest } from './store';

interface NotAddressCardProps {
  request: CardRequest;
  host: Node | null;
  onAsk: () => void;
  onClose: () => void;
}

/** Context menu "Save address to Lune…" on text that isn't one — offer to ask about it instead. */
export function NotAddressCard({ request, host, onAsk, onClose }: NotAddressCardProps) {
  return (
    <CardShell range={request.range} host={host} onClose={onClose} closable focusKey="invalid" fromChip={!!request.fromChip}>
      <div className="grid gap-1">
        <p className="text-[15px] leading-5 font-medium">That's not a Solana address</p>
        <p className="line-clamp-3 text-[13px] leading-5 [overflow-wrap:anywhere] text-muted">“{request.text}”</p>
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        <Button className="flex-1" icon={<MessageCircle className="size-4" />} onClick={onAsk} data-autofocus>
          Ask Lune about it
        </Button>
      </div>
    </CardShell>
  );
}
