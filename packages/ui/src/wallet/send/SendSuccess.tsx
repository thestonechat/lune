import type { Counterparty, Money } from "@lune/core/contracts";
import type { SendToken } from "./draft";
import { recipientLabel } from "../../chat/format";
import { baseUnitsToUsd } from "../amount";
import { HeroPerson, HeroToken, SuccessHero, SuccessView } from "../SuccessView";

/** The end of a send: the token flows to the recipient, the amount is the star, and who it went to underneath. */
export function SendSuccess({
  amount,
  to,
  held,
  explorerUrl,
  onDone,
  compact = false,
}: {
  amount: Money;
  to: Counterparty;
  /** The sent token as held, for its logo and price. */
  held: SendToken | undefined;
  explorerUrl: string | null;
  onDone: () => void;
  compact?: boolean;
}) {
  return (
    <SuccessView
      hero={<SuccessHero from={<HeroToken symbol={amount.token.symbol} logoUrl={amount.token.iconUrl ?? held?.token.iconUrl ?? null} />} to={<HeroPerson name={to.name} />} compact={compact} />}
      title="Sent"
      amount={amount}
      usd={baseUnitsToUsd(amount.amount, amount.token.decimals, held?.priceUsd ?? null)}
      line={`to ${recipientLabel(to)}`}
      explorerUrl={explorerUrl}
      onDone={onDone}
      compact={compact}
    />
  );
}
