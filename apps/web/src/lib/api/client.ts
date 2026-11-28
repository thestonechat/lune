/**
 * The ONE seam between UI and backend for REST data. Everything in the app talks to `api`.
 *   real → ./http.ts, fetch against the routes documented in `@lune/core/contracts` (Bearer session from lib/session.ts)
 *   mock → ./mock, the in-browser demo wallet
 * Which one is decided per call by `dataSource()` (lib/source.ts). Chat streaming has its own seam with the same
 * switch: src/lib/agent/transport.ts. Framework-agnostic on purpose so the extension can share it later.
 */
import type {
  ActivityItem,
  ActivityPage,
  Allowance,
  Approval,
  ApprovalStatus,
  Join,
  JoinAccepted,
  JoinCreated,
  JoinRequest,
  JoinStatus,
  Contact,
  LookalikeCheck,
  Me,
  OnboardingRequest,
  OnboardingResponse,
  OwnerSignature,
  OwnerSigner,
  OwnerSignRequest,
  PairingClaimed,
  PairingClaimOptions,
  PairingClaimRequest,
  PairingClaimStatus,
  PasskeyAssertion,
  PasskeyOptionsResponse,
  Rule,
  RuleRun,
  SaveContactRequest,
  SaveContactResponse,
  SessionToken,
  HistoryRange,
  TokenHistory,
  WalletOverview,
} from "@lune/core/contracts";
import type { SendRequest, SwapQuote, SwapQuoteRequest, SwapRequest, SwapToken } from "@lune/ui/wallet";
import { dataSource } from "../source";
import { httpApi } from "./http";
import { mockApi } from "./mock";

export { ApiError, isApiError } from "./errors";

export type PasskeyCreationOptions = PairingClaimOptions["options"];
export type PasskeyRequestOptions = Extract<OwnerSignRequest, { type: "passkey" }>["options"];

export interface ApiClient {
  // ── Session ── `unauthorized` from getMe = signed out / not onboarded.
  getMe(): Promise<Me>;
  /** Options for `createPasskey`, plus the wallet's main token (`periodLimit` is in its base units). */
  onboardingPasskeyOptions(displayName: string): Promise<PasskeyOptionsResponse>;
  /** Creates the wallet. The response carries the session and the `update_allowance` approval that switches the AI on. */
  onboard(input: OnboardingRequest): Promise<OnboardingResponse>;
  loginPasskeyOptions(): Promise<PasskeyRequestOptions>;
  /** Ends a session on the server (sign out). */
  revokeSession(id: string): Promise<void>;
  login(assertion: PasskeyAssertion): Promise<SessionToken>;

  // ── Wallet ──
  getWallet(): Promise<WalletOverview>;
  getAllowance(): Promise<Allowance | null>;
  /** → `update_allowance` approval to sign. */
  requestAllowanceUpdate(input: { periodLimit: string }): Promise<Approval>;
  listActivity(cursor?: string): Promise<ActivityPage>;
  getActivity(id: string): Promise<ActivityItem>;
  listRules(): Promise<Rule[]>;
  listRuleRuns(): Promise<RuleRun[]>;
  setRuleStatus(id: string, action: "pause" | "resume"): Promise<Rule>;

  // ── Contacts ──
  listContacts(): Promise<Contact[]>;
  checkLookalike(address: string): Promise<LookalikeCheck>;
  /** → approval the owner confirms with a passkey; the contact exists once it is executed. */
  saveContact(input: SaveContactRequest): Promise<SaveContactResponse>;

  // ── Send / Swap ── each returns the approval the owner signs (payment / swap, simulated).
  createSend(input: SendRequest): Promise<Approval>;
  listSwapTokens(): Promise<SwapToken[]>;
  quoteSwap(input: SwapQuoteRequest): Promise<SwapQuote>;
  createSwap(input: SwapRequest): Promise<Approval>;

  // ── Market ── a wallet token's price over time (its mainnet twin's), for the token screen.
  getTokenHistory(mint: string, range: HistoryRange): Promise<TokenHistory>;

  // ── Approvals ──
  listApprovals(status?: ApprovalStatus): Promise<Approval[]>;
  getApproval(id: string): Promise<Approval>;
  prepareApproval(id: string, signer: OwnerSigner): Promise<OwnerSignRequest>;
  submitApproval(id: string, signature: OwnerSignature): Promise<Approval>;
  rejectApproval(id: string): Promise<Approval>;

  // ── Pairing, phone side ── `expired` = code used up, timed out or unknown.
  getPairingClaim(code: string): Promise<PairingClaimOptions>;
  claimPairing(input: PairingClaimRequest): Promise<PairingClaimed>;
  /** Poll until "completed" (carries this phone's session, once) or "rejected" / "expired". */
  getPairingClaimStatus(claimToken: string): Promise<PairingClaimStatus>;

  // ── Joining an existing wallet ("I already have Lune") ── `expired` = code used up, timed out or unknown.
  /** New device, no session: options for its passkey (fetch before the Face ID tap). It doesn't know the wallet's name yet. */
  joinPasskeyOptions(): Promise<PasskeyCreationOptions>;
  createJoin(input: JoinRequest): Promise<JoinCreated>;
  /** Poll until "completed" (carries this device's session, once) or "rejected" / "expired". */
  getJoinStatus(joinToken: string): Promise<JoinStatus>;
  /** The new device takes its request back. `conflict` = an owner already signed: this device is on that wallet. */
  cancelJoin(joinToken: string): Promise<JoinStatus>;
  /** Owner side: who is asking. Accepting opens the `add_signer` approval (`approvalId`) to sign; reject works before or after. */
  getJoin(code: string): Promise<Join>;
  /** With `signer`, the answer also carries the approval's sign request, so Face ID is the only step left. */
  acceptJoin(code: string, signer?: OwnerSigner): Promise<JoinAccepted>;
  rejectJoin(code: string): Promise<Join>;
}

const pick = (): ApiClient => (dataSource() === "mock" ? mockApi : httpApi);

export const api = new Proxy({} as ApiClient, {
  get: (_, method: keyof ApiClient) => pick()[method],
});
