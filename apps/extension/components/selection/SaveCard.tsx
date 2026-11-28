import type { SolanaAddress } from '@lune/core/types';
import { useState, type MouseEvent } from 'react';
import { CardShell } from './CardShell';
import { ConfirmPanel } from './ConfirmPanel';
import { FailedState, KnownState, SavedState } from './CardStates';
import { LookalikeWarning } from './LookalikeWarning';
import { SaveForm } from './SaveForm';
import type { CardRequest } from './store';
import { useAutoClose } from './useAutoClose';
import { useSaveFlow } from './useSaveFlow';

const SUCCESS_CLOSE_MS = 2500;

interface SaveCardProps {
  request: CardRequest & { address: SolanaAddress };
  host: Node | null;
  onClose: () => void;
}

/** Select-to-save card: check → name → confirm with your password (in an extension frame) → success. */
export function SaveCard({ request, host, onClose }: SaveCardProps) {
  const { address, page } = request;
  const { step, save, verify, retry } = useSaveFlow({ address, pageUrl: page.url, initialStep: request.initialStep });
  const [name, setName] = useState(step.name === 'saving' || step.name === 'confirm' ? step.contactName : '');
  const autoClose = useAutoClose(step.name === 'saved', SUCCESS_CLOSE_MS, onClose);

  const confirm = (event: MouseEvent<HTMLButtonElement>) => {
    // A page script can call .click() on our button; only a real user press may confirm a new contact.
    if (event.nativeEvent.isTrusted && step.name === 'review' && name.trim()) void save(step.check, name.trim());
  };

  const body = () => {
    switch (step.name) {
      case 'checking':
        return <SaveForm address={address} pageUrl={page.url} name={name} onNameChange={setName} checking saving={false} onConfirm={confirm} onCancel={onClose} />;
      case 'review':
      case 'saving': {
        const saving = step.name === 'saving';
        if (step.check.verdict === 'known') {
          return <KnownState name={step.check.matches[0]?.contact?.name ?? 'a contact'} address={address} pageUrl={page.url} onClose={onClose} />;
        }
        if (step.check.verdict === 'lookalike') {
          return <LookalikeWarning check={step.check} name={name} onNameChange={setName} saving={saving} onConfirm={confirm} onCancel={onClose} />;
        }
        return <SaveForm address={address} pageUrl={page.url} name={name} onNameChange={setName} checking={false} saving={saving} onConfirm={confirm} onCancel={onClose} />;
      }
      case 'confirm':
        return <ConfirmPanel name={step.contactName} approvalId={step.approvalId} onHint={verify} onCancel={onClose} />;
      case 'saved':
        return <SavedState name={step.contactName} />;
      case 'failed':
        return <FailedState message={step.message} onRetry={retry} onClose={onClose} />;
    }
  };

  return (
    <CardShell range={request.range} host={host} onClose={onClose} closable={step.name !== 'saving'} focusKey={step.name} fromChip={!!request.fromChip} {...(step.name === 'saved' ? autoClose : {})}>
      {body()}
    </CardShell>
  );
}
