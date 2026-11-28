import { RecipientField, RecipientList, type SendDraftControls } from '@lune/ui/wallet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useRecipients } from './useSend';

/** Who to send to: search contacts or paste an address; recents and contacts underneath. */
export function RecipientStep({ draft, onBack }: { draft: SendDraftControls; onBack: () => void }) {
  const { query } = draft.draft;
  const { contacts, recents, check, checking, firstTime } = useRecipients(query);
  return (
    <>
      <ScreenHeader title="Send" onBack={onBack} />
      <div className="px-4 pb-3">
        <RecipientField value={query} onChange={draft.setQuery} compact />
      </div>
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        <RecipientList query={query} recents={recents} contacts={contacts} check={check} checking={checking} firstTime={firstTime} onPick={draft.pick} compact />
      </div>
    </>
  );
}
