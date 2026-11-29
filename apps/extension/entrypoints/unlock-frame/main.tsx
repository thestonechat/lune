/**
 * Embedded by the in-page save card: the owner sees whose address is being saved and confirms it with their password
 * or Touch ID here, in the extension's origin, where the web page can't read keystrokes. `?approval=<id>` names the save.
 *
 * This page never posts a message to its parent: a MessageEvent would hand the embedding site this window
 * (`event.source`), and with it the means to navigate the frame to a look-alike. The card gives the frame a fixed
 * height and learns the outcome from the background.
 */
import { mountPage } from '@/lib/mount';
import { ConfirmForm } from './ConfirmForm';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const approvalId = new URLSearchParams(location.search).get('approval');

// Cross-origin frames can't autofocus; the card focuses this frame on load, and focus is forwarded to the field.
window.addEventListener('focus', () => {
  if (document.activeElement === document.body) document.querySelector<HTMLInputElement>('form input')?.focus();
});

void mountPage(
  approvalId && UUID.test(approvalId) ? (
    <ConfirmForm approvalId={approvalId} />
  ) : (
    <p className="text-[13px] text-muted">Nothing to confirm here. Open Lune from the toolbar.</p>
  ),
);
