/**
 * Embedded by the in-page save card: the owner confirms a pending contact save with their password here, in the
 * extension's origin, where the web page can't read keystrokes. `?approval=<id>` names the save to confirm.
 */
import type { FrameMessage } from '@/components/selection/frameMessages';
import { mountPage } from '@/lib/mount';
import { ConfirmForm } from './ConfirmForm';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const approvalId = new URLSearchParams(location.search).get('approval');
/** Only the embedding page should hear us (the messages carry nothing secret either way). */
const parentOrigin = location.ancestorOrigins?.[0] ?? '*';
const post = (message: FrameMessage) => window.parent.postMessage(message, parentOrigin);

// Cross-origin frames can't autofocus; the card focuses this frame on load, and focus is forwarded to the field.
window.addEventListener('focus', () => {
  if (document.activeElement === document.body) document.querySelector<HTMLInputElement>('form input')?.focus();
});

// Let the card size the frame to fit (an inline error adds a line). Body padding is p-1 on both sides.
const root = document.getElementById('root')!;
new ResizeObserver(() => post({ lune: 'frame-size', height: root.offsetHeight + 8 })).observe(root);

void mountPage(
  approvalId && UUID.test(approvalId) ? (
    <ConfirmForm approvalId={approvalId} onConfirmed={() => post({ lune: 'confirmed', approvalId })} />
  ) : (
    <p className="text-[13px] text-muted">Nothing to confirm here. Open Lune from the toolbar.</p>
  ),
);
