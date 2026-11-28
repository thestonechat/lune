"use client";

import type { Counterparty } from "@lune/core/contracts";
import { AmountKeypad, AmountPanel, assessAmount, type SendDraftControls, type SendToken, TokenList, WalletButton } from "@lune/ui/wallet";
import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";

/** Step 2: how much, on the keypad (no system keyboard), then Review. */
export function AmountStep({
  draft,
  recipient,
  token,
  tokens,
  onReview,
}: {
  draft: SendDraftControls;
  recipient: Counterparty;
  token: SendToken;
  tokens: SendToken[];
  onReview: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const { ready, label } = assessAmount(draft.draft, token);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col pb-4">
        <AmountPanel
          draft={draft.draft}
          token={token}
          recipient={recipient}
          onToggleUnit={() => draft.toggleUnit(token)}
          onMax={() => draft.max(token)}
          onPickToken={tokens.length > 1 ? () => setPicking(true) : undefined}
        />
      </div>
      <AmountKeypad onKey={(key) => draft.press(key, token)} onClear={draft.clearEntry} />
      <WalletButton block className="mt-3" disabled={!ready} onClick={onReview}>
        {label}
      </WalletButton>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Token">
        <div className="pb-4">
          <TokenList
            tokens={tokens}
            selected={token.token.mint}
            onPick={(t) => {
              draft.setToken(t.token.mint);
              setPicking(false);
            }}
          />
        </div>
      </Sheet>
    </div>
  );
}
