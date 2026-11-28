import type { Counterparty } from '@lune/core/contracts';
import { AmountPanel, assessAmount, TokenList, type SendDraftControls, type SendToken } from '@lune/ui/wallet';
import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Sheet } from '@/components/ui/Sheet';

interface AmountStepProps {
  draft: SendDraftControls;
  recipient: Counterparty;
  token: SendToken;
  tokens: SendToken[];
  onReview: () => void;
}

/** How much: type into the amount, switch USD ⇄ token, Max, change token; Review creates the approval. */
export function AmountStep({ draft, recipient, token, tokens, onReview }: AmountStepProps) {
  const [picking, setPicking] = useState(false);
  const closePicker = useCallback(() => setPicking(false), []);
  const { ready, label } = assessAmount(draft.draft, token);
  const review = () => ready && onReview();

  return (
    <>
      <ScreenHeader title="Send" onBack={draft.unpick} />
      <div className="flex min-h-0 flex-1 flex-col px-4 pt-1 pb-4">
        <div className="flex min-h-0 flex-1 flex-col">
          <AmountPanel
            draft={draft.draft}
            token={token}
            recipient={recipient}
            editable={{ onType: (text) => draft.type(text, token), onEnter: review }}
            onToggleUnit={() => draft.toggleUnit(token)}
            onMax={() => draft.max(token)}
            onPickToken={tokens.length > 1 ? () => setPicking(true) : undefined}
            compact
          />
        </div>
        <Button size="lg" block className="mt-4" disabled={!ready} onClick={review}>
          {label}
        </Button>
      </div>
      <Sheet open={picking} onClose={closePicker} title="Token">
        <TokenList
          tokens={tokens}
          selected={token.token.mint}
          onPick={(t) => {
            draft.setToken(t.token.mint);
            setPicking(false);
          }}
          compact
        />
      </Sheet>
    </>
  );
}
