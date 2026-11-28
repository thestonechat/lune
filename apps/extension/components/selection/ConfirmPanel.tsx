import { useEffect, useRef, useState } from 'react';
import { browser, type PublicPath } from 'wxt/browser';
import { Button } from '@/components/ui/Button';
import { isFrameMessage } from './frameMessages';

/** Extension page, not page DOM: the password is typed in an origin the web page cannot read. */
const FRAME_URL = browser.runtime.getURL('/unlock-frame.html' as PublicPath);
const FRAME_ORIGIN = new URL(FRAME_URL).origin;
/** Until the frame reports its own height. */
const INITIAL_HEIGHT = 136;
const MAX_HEIGHT = 240;

interface ConfirmPanelProps {
  name: string;
  approvalId: string;
  /** The frame says it confirmed. Only a hint: the caller re-checks the real status with the background. */
  onHint: () => void;
  onCancel: () => void;
}

/** "Confirm it's you" (password or Touch ID, in the frame) — the contact save only happens once the owner's key signs it. */
export function ConfirmPanel({ name, approvalId, onHint, onCancel }: ConfirmPanelProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(INITIAL_HEIGHT);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== FRAME_ORIGIN || !isFrameMessage(event.data)) return;
      if (event.data.lune === 'frame-size') setHeight(Math.min(Math.max(Math.ceil(event.data.height), 48), MAX_HEIGHT));
      else if (event.data.approvalId === approvalId) onHint();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [approvalId, onHint]);

  return (
    <div className="grid gap-3">
      <div className="grid gap-0.5">
        <p className="text-[15px] leading-5 font-medium">Confirm it’s you</p>
        <p className="text-[13px] leading-5 text-muted">
          Saving <span className="font-medium text-ink [overflow-wrap:anywhere]">{name}</span>. Only you can add contacts.
        </p>
      </div>
      <iframe
        ref={frame}
        src={`${FRAME_URL}?approval=${encodeURIComponent(approvalId)}`}
        title="Confirm in Lune"
        // Touch ID (WebAuthn) runs inside the frame, in the extension's origin.
        allow="publickey-credentials-get"
        // Cross-origin frames can't autofocus themselves; focusing the frame lets it move focus to the password field.
        onLoad={() => frame.current?.focus()}
        style={{ height }}
        className="-mx-1 block w-[calc(100%+8px)] border-0 bg-transparent"
      />
      <Button variant="ghost" size="sm" className="justify-self-end" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
