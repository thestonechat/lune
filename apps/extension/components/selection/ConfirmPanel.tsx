import { useRef } from 'react';
import { browser, type PublicPath } from 'wxt/browser';
import { Button } from '@/components/ui/Button';

/** Extension page, not page DOM: the password is typed in an origin the web page cannot read. */
const FRAME_URL = browser.runtime.getURL('/unlock-frame.html' as PublicPath);
/**
 * The frame's content is this tall in every state (see ConfirmForm). The frame never tells us its size: a message
 * from it would hand the page its window, and with that the means to navigate it.
 */
const FRAME_HEIGHT = 172;

interface ConfirmPanelProps {
  approvalId: string;
  onCancel: () => void;
}

/**
 * "Confirm it's you": the frame states whose address is being saved and takes the password or Touch ID — the contact
 * save only happens once the owner's key signs it. The card learns the outcome from the background (useSaveFlow).
 */
export function ConfirmPanel({ approvalId, onCancel }: ConfirmPanelProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const loaded = useRef(false);

  const onLoad = () => {
    // Lune's page loads once. A second load means the frame was navigated away: a password must not be typed into that.
    if (loaded.current) return onCancel();
    loaded.current = true;
    // Cross-origin frames can't autofocus themselves; focusing the frame lets it move focus to the password field.
    frame.current?.focus();
  };

  return (
    <div className="grid gap-3">
      <p className="text-[15px] leading-5 font-medium">Confirm it’s you</p>
      <iframe
        ref={frame}
        src={`${FRAME_URL}?approval=${encodeURIComponent(approvalId)}`}
        title="Confirm in Lune"
        // Touch ID (WebAuthn) runs inside the frame, in the extension's origin.
        allow="publickey-credentials-get"
        onLoad={onLoad}
        style={{ height: FRAME_HEIGHT }}
        className="-mx-1 block w-[calc(100%+8px)] border-0 bg-transparent"
      />
      <Button variant="ghost" size="sm" className="justify-self-end" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
