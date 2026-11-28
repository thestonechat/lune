/**
 * The extension's only door to the Lune server, which keeps contacts and relays transactions to the chain. Shapes come from @lune/core/contracts.
 *
 * The chat agent streams through lib/agent/transport.ts (separate swap point).
 *
 * `api` is the real server (./http). Dev builds can switch to the in-browser mock (./mock) from the scenario panel;
 * the mock is loaded with a dynamic import behind `import.meta.env.DEV`, so production never ships it.
 */
import type {
  Allowance,
  AllowanceUpdateRequest,
  ActivityPage,
  Approval,
  ApprovalPrepareRequest,
  ApprovalStatus,
  ApprovalSubmitRequest,
  Contact,
  Join,
  JoinAccepted,
  JoinAcceptRequest,
  JoinCreated,
  JoinRequest,
  JoinStatus,
  LookalikeCheck,
  LookalikeCheckRequest,
  OnboardingRequest,
  OnboardingResponse,
  OwnerSignRequest,
  Pairing,
  PairingCreated,
  Rule,
  SaveContactRequest,
  SaveContactResponse,
  SuggestNameRequest,
  SuggestNameResponse,
  HistoryRange,
  TokenHistory,
  WalletOverview,
} from '@lune/core/contracts';
import type { SendRequest, SwapQuote, SwapQuoteRequest, SwapRequest, SwapToken } from '@lune/ui/wallet';
import { currentBackend, onBackendChange } from './backend';
import { httpApi } from './http';

export interface LuneApi {
  // wallet
  getWallet(): Promise<WalletOverview | null>;
  getAllowance(): Promise<Allowance | null>;
  listActivity(cursor?: string): Promise<ActivityPage>;
  updateAllowance(request: AllowanceUpdateRequest): Promise<Approval>;
  onboard(request: OnboardingRequest): Promise<OnboardingResponse>;
  // contacts
  listContacts(): Promise<Contact[]>;
  checkAddress(request: LookalikeCheckRequest): Promise<LookalikeCheck>;
  saveContact(request: SaveContactRequest): Promise<SaveContactResponse>;
  removeContactAddress(addressId: string): Promise<Approval>;
  /** Page text around a selected address → a name to prefill (null when the page does not say). */
  suggestContactName(request: SuggestNameRequest): Promise<SuggestNameResponse>;
  // send / swap: each returns the approval the owner signs (payment / swap, simulated)
  createSend(request: SendRequest): Promise<Approval>;
  listSwapTokens(): Promise<SwapToken[]>;
  quoteSwap(request: SwapQuoteRequest): Promise<SwapQuote>;
  createSwap(request: SwapRequest): Promise<Approval>;
  // market: a wallet token's price over time (its mainnet twin's), for the token screen
  getTokenHistory(mint: string, range: HistoryRange): Promise<TokenHistory>;
  // approvals (owner signing = prepare → vault.signMessage → submit)
  listApprovals(status?: ApprovalStatus): Promise<Approval[]>;
  getApproval(id: string): Promise<Approval>;
  prepareApproval(id: string, request: ApprovalPrepareRequest): Promise<OwnerSignRequest>;
  submitApproval(id: string, request: ApprovalSubmitRequest): Promise<Approval>;
  rejectApproval(id: string): Promise<Approval>;
  // rules (automations the agent set up, each owner-approved when created)
  listRules(): Promise<Rule[]>;
  setRuleStatus(id: string, action: 'pause' | 'resume'): Promise<Rule>;
  // pairing ("Add to phone")
  createPairing(): Promise<PairingCreated>;
  getPairing(id: string): Promise<Pairing>;
  // joining an existing wallet ("I already have Lune"); codes are normalized with `joinCodeSchema`
  /** New device, unauthenticated: its key with proof → a code to show. */
  createJoin(request: JoinRequest): Promise<JoinCreated>;
  /** New device, unauthenticated: "completed" carries its session (once). */
  getJoinStatus(joinToken: string): Promise<JoinStatus>;
  /** Owner device: who is asking to join. */
  getJoin(code: string): Promise<Join>;
  /** Owner device: opens the `add_signer` approval; with `signer`, also returns what to sign (no separate prepare). */
  acceptJoin(code: string, request: JoinAcceptRequest): Promise<JoinAccepted>;
  rejectJoin(code: string): Promise<Join>;
  /** New device, unauthenticated: takes its request back. `conflict` = an owner already signed it onto a wallet. */
  cancelJoin(joinToken: string): Promise<JoinStatus>;
  /** Fires when server-side data may have changed (Realtime Broadcast in the real client). Returns an unsubscribe. */
  subscribe(listener: () => void): () => void;
}

type AsyncMethods = Exclude<keyof LuneApi, 'subscribe'>;

/** Dev only: every call goes to whichever backend the scenario panel selected. */
function switchable(load: () => Promise<LuneApi>): LuneApi {
  const target = async () => ((await currentBackend()) === 'mock' ? load() : httpApi);
  const forward = <K extends AsyncMethods>(key: K) =>
    (async (...args: Parameters<LuneApi[K]>) => {
      const backend = await target();
      return (backend[key] as (...a: Parameters<LuneApi[K]>) => ReturnType<LuneApi[K]>)(...args);
    }) as LuneApi[K];
  const methods = Object.fromEntries(
    (Object.keys(httpApi) as (keyof LuneApi)[]).filter((k): k is AsyncMethods => k !== 'subscribe').map((k) => [k, forward(k)]),
  ) as Omit<LuneApi, 'subscribe'>;

  return {
    ...methods,
    subscribe(listener) {
      let off = () => {};
      let closed = false;
      const attach = async () => {
        const backend = await target();
        if (!closed) off = backend.subscribe(listener);
      };
      void attach();
      const offChange = onBackendChange(() => {
        off();
        listener();
        void attach();
      });
      return () => {
        closed = true;
        off();
        offChange();
      };
    },
  };
}

export const api: LuneApi = import.meta.env.DEV ? switchable(() => import('./mock').then((m) => m.mockApi)) : httpApi;
