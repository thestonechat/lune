import type { SolanaAddress } from '@lune/core/types';
import { useCallback, useState, type MouseEvent } from 'react';
import { useContactGrace } from '@/hooks/useContactGrace';
import { CardShell, type CloseReason } from './CardShell';
import { ConfirmPanel } from './ConfirmPanel';
import { FailedState, KnownState, SavedState } from './CardStates';
import { LookalikeWarning } from './LookalikeWarning';
import { SaveForm } from './SaveForm';
import { saveLayoutId } from './SelectionChip';
import type { CardRequest } from './store';
import { useAutoClose } from './useAutoClose';
import { useNameSuggestion } from './useNameSuggestion';
import { useSaveFlow, type SaveStep } from './useSaveFlow';

const SUCCESS_CLOSE_MS = 2500;

interface SaveCardProps {
  request: CardRequest & { address: SolanaAddress };
  host: Node | null;
  onClose: (reason?: CloseReason) => void;
}

/**
 * Select-to-save card: check → name (Lune suggests one from the page) → confirm with your password (in an extension
 * frame) → success.
 */
export function SaveCard({ request, host, onClose }: SaveCardProps) {
  const { address, page } = request;
  // Opened from a chip whose check already answered: start from it (the reference must stay stable for the flow).
  const [initialStep] = useState<SaveStep | undefined>(() => request.initialStep ?? (request.check && { name: 'review', check: request.check }));
  const { step, save, retry, abandon } = useSaveFlow({ address, pageUrl: page.url, initialStep });
  // Asked for at once (it is ready by the time the check is), but only ever shown for a first-time address: a lookalike
  // prefilled with the name it imitates is the scam itself.
  const asked = useNameSuggestion(request.check && request.check.verdict !== 'new' ? null : (request.nameContext ?? null));
  const suggestion = step.name === 'review' && step.check.verdict === 'new' ? asked : null;
  /** What the owner typed; until they type, the field shows the suggestion. */
  const [typed, setTyped] = useState<string | null>(step.name === 'saving' || step.name === 'confirm' ? step.contactName : null);
  const grace = useContactGrace();
  const name = typed ?? suggestion?.name ?? '';
  const suggested = typed === null && suggestion ? (suggestion.pending ? 'pending' : suggestion.name ? 'filled' : null) : null;
  /** However the card closes, a save still waiting for the confirmation goes with it. */
  const close = useCallback(
    (reason?: CloseReason) => {
      abandon();
      onClose(reason);
    },
    [abandon, onClose],
  );
  /** Closed from inside the card (buttons, auto-close): never an outside press. */
  const cancel = useCallback(() => close(), [close]);
  const autoClose = useAutoClose(step.name === 'saved', SUCCESS_CLOSE_MS, cancel);

  const confirm = (event: MouseEvent<HTMLButtonElement>) => {
    // A page script can call .click() on our button; only a real user press may confirm a new contact.
    if (event.nativeEvent.isTrusted && step.name === 'review' && name.trim()) void save(step.check, name.trim());
  };

  const body = () => {
    switch (step.name) {
      case 'checking':
        return <SaveForm address={address} pageUrl={page.url} name={name} suggested={suggested} graceLeft={grace.left} onNameChange={setTyped} checking saving={false} onConfirm={confirm} onCancel={cancel} />;
      case 'review':
      case 'saving': {
        const saving = step.name === 'saving';
        if (step.check.verdict === 'known') {
          return <KnownState name={step.check.matches[0]?.contact?.name ?? 'a contact'} address={address} pageUrl={page.url} onClose={cancel} />;
        }
        if (step.check.verdict === 'lookalike') {
          return <LookalikeWarning check={step.check} name={typed ?? ''} onNameChange={setTyped} saving={saving} onConfirm={confirm} onCancel={cancel} />;
        }
        return (
          <SaveForm address={address} pageUrl={page.url} name={name} suggested={suggested} graceLeft={grace.left} onNameChange={setTyped} checking={false} saving={saving} onConfirm={confirm} onCancel={cancel} />
        );
      }
      case 'confirm':
        return <ConfirmPanel approvalId={step.approvalId} onCancel={cancel} />;
      case 'saved':
        return <SavedState name={step.contactName} />;
      case 'failed':
        return <FailedState message={step.message} onRetry={retry} onClose={cancel} />;
    }
  };

  return (
    <CardShell
      range={request.range}
      host={host}
      onClose={close}
      closable={step.name !== 'saving'}
      focusKey={step.name}
      fromChip={!!request.fromChip}
      layoutId={saveLayoutId(address)}
      {...(step.name === 'saved' ? autoClose : {})}
    >
      {body()}
    </CardShell>
  );
}
