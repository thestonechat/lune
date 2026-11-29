/**
 * The seam between the agent's wallet tools and the real wallet (chain + database).
 * Tools resolve what the user meant (contact names, amounts) and call this interface with exact values; the
 * provider decides what the AI key may do on its own and what needs the owner. Everything is scoped to a user.
 *
 * The web app runs the agent on the real wallet (apps/web/src/server/agent-wallet.ts, handed in through `AgentDeps`);
 * `mockWallet` (./mock.ts) backs the CLI harness and the tests.
 */
import type { ActivityItem, Allowance, Approval, Counterparty, Money, Portfolio, Rule, RuleParams, SwapQuote, Token } from "@lune/core/contracts";
import type { SolanaAddress } from "@lune/core/types";
import type { WidgetOf } from "../widgets";

/** A saved contact as the agent needs it: who it is and where they can be paid on the wallet's network. */
export interface WalletContact {
  id: string;
  name: string;
  /** "mom", "my designer" — other names the user calls them. */
  aliases: string[];
  kind: "person" | "business" | "merchant";
  addresses: SolanaAddress[];
}

export type TxResult = Omit<WidgetOf<"tx_result">, "type">;
/** `message` says why in plain words. It goes to the model and behind the step's "i"; the card is drawn from the other fields. */
export type Blocked = Pick<WidgetOf<"blocked">, "reason" | "amount" | "counterparty"> & { message: string };

/**
 * What an acting call did, decided by the provider (server policy + chain), never by the model:
 *   `executed`           the AI key sent a transaction. `tx.status: "failed"` + `blockedByChain` = the on-chain
 *                        spend cap rejected it (kept visible on purpose: it is the proof the cap holds).
 *   `approval_required`  nothing was sent; the owner can sign it (recipient is not a saved contact, or over the cap).
 *   `blocked`            Lune refused outright: no transaction, nothing to approve.
 */
export type ActionOutcome =
  | { kind: "executed"; tx: TxResult }
  | { kind: "approval_required"; approval: Approval }
  | { kind: "blocked"; blocked: Blocked };

export interface PayRequest {
  /** `contactId: null` = not a saved contact: the provider must not let the AI key pay it on its own. */
  to: Counterparty;
  amount: Money;
  memo: string | null;
  /** The tool call id: a retried call must not pay twice. */
  idempotencyKey: string;
}

/**
 * A swap as the user asked for it. The provider finds the tokens and prices the trade itself: nothing a model would
 * have to copy from an earlier result (a quote id) is part of it.
 */
export interface SwapOrder {
  /** Tokens as the user named them ("SOL", "tUSD"; "USD" is the wallet's dollar token). */
  sell: string;
  buy: string;
  /** A decimal amount, counted in what `amountIn` says. */
  amount: string;
  /** `sell`: that much of the token sold. `buy`: that much of the token bought. `usd`: that many US dollars' worth. */
  amountIn: "sell" | "buy" | "usd";
}

/** A rule as the user asked for it. `params` is the contract's `RuleParams`: exact tokens, base-unit amounts, a saved contact. */
export interface RuleRequest {
  /** Short and human: "Buy 10 tUSD of SOL every week". Shown on the approval and in the rules list. */
  name: string;
  params: RuleParams;
  /** The tool call id: a retried call must not file a second approval. */
  idempotencyKey: string;
}

export interface WalletProvider {
  /** Spendable balance in the wallet's default token (what "dollars" means) plus all holdings. */
  getOverview(userId: string): Promise<{ balance: Money; portfolio: Portfolio }>;
  /** What the AI key may spend on its own; null until the owner grants an allowance. */
  getAllowance(userId: string): Promise<Allowance | null>;
  getHistory(userId: string, limit: number): Promise<ActivityItem[]>;
  /** Read-only: no agent tool may add or change a contact; saving one needs the owner. */
  listContacts(userId: string): Promise<WalletContact[]>;
  /** The wallet's token for a symbol, or null if the wallet doesn't know it. */
  findToken(userId: string, symbol: string): Promise<Token | null>;
  /**
   * `pay` and `swap` throw an error that carries `code: "conflict"` when the action is under way and its outcome is not
   * known yet: an earlier attempt with the same `idempotencyKey` is still being processed, or this one went out and
   * the network has not confirmed it in time. Nothing is sent twice, and the tool tells the model not to start over.
   */
  pay(userId: string, request: PayRequest): Promise<ActionOutcome>;
  /** What a swap would come to right now, for "how much would I get": Lune's fee is part of `sell`, and nothing is traded. Throws with a message for the user when the tokens cannot be traded. */
  quoteSwap(userId: string, order: SwapOrder): Promise<SwapQuote>;
  /**
   * Prices the swap and makes it, in one step: what the AI may do alone is sent (the receipt carries what was really
   * traded), otherwise the owner is asked. Throws with a message for the user when the tokens cannot be traded.
   */
  swap(userId: string, request: SwapOrder & { idempotencyKey: string }): Promise<ActionOutcome>;

  /** The user's rules, newest first. A rule still waiting for its approval is not listed: it does not exist yet. */
  listRules(userId: string): Promise<Rule[]>;
  /**
   * Never creates the rule: files a `create_rule` approval (`requestedVia: "chat"`) and returns it. The owner confirms
   * once; the rule starts then, and its runs are signed by the AI key inside the allowance.
   * Throws with a message for the user when the rule cannot be offered (unknown token, recipient not a saved contact).
   */
  requestRule(userId: string, request: RuleRequest): Promise<Approval>;
  /** Takes an active rule off the schedule. It only narrows what the AI does, so no approval. Throws if the rule is not the user's or not active. */
  pauseRule(userId: string, ruleId: string): Promise<Rule>;
  /** One of the user's approvals, with its simulation when it moves funds; null when the user has none with this id. Ids come from the wallet's own records, never from the model. */
  getApproval(userId: string, approvalId: string): Promise<Approval | null>;
}
