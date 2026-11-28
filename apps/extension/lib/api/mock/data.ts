/** MOCK — demo seed data shaped exactly like @lune/core/contracts. Delete with the rest of lib/api/mock. */
import type { ActivityItem, Allowance, Approval, Contact, Counterparty, Pairing, Token, Wallet } from '@lune/core/contracts';
import type { SolanaAddress, SolanaSignature } from '@lune/core/types';
import { APP_URL, explorerAddressUrl, explorerTxUrl } from '@/lib/env';

const addr = (value: string) => value as SolanaAddress;
const sig = (value: string) => value as SolanaSignature;

export const TUSD: Token = { mint: addr('2VCr972NnAEqVufkwgsN2vRun5pQSLyzAbuh8y7nt8qo'), symbol: 'tUSD', name: 'Test USD', decimals: 6 };
export const SOL: Token = { mint: addr('So11111111111111111111111111111111111111112'), symbol: 'SOL', name: 'Solana', decimals: 9 };
export const SOL_PRICE_USD = 188.42;
export const SOL_CHANGE_24H_PCT = -6.1;

export const ADDRESSES = {
  nika: addr('7w9w4L8i47ALCTYv81NF9i4FzxCKHos1DgD4CSZ5gTA6'),
  /** Same first/last 4 as Nika, different middle — the address-poisoning demo. */
  nikaLookalike: addr('7w9wQoTEEa6obhyzF6412fBmDqFiqqzwx5DKfgDjgTA6'),
  giorgi: addr('2fSChz5ufTsf5WZueK3cwUSw63tvnaQJcEuKkwhd6d2a'),
  supra: addr('HYHZ6H37boBS8gCkbkFWHod2nHdmy5rLjcSYbkQesBvM'),
  attacker: addr('DxFSSFQ4oEEyGXjLRHyB1CogdFGcMuTnieHP924ZqKx2'),
  bank: addr('DXUaohQukHmQCMZ2rxNt2FhGGAuPqBRBuvJJHpu1Fpis'),
  vault: addr('14kgsH63wP2J8uhx3PbQUvxyf9F8nY7yqNhv2rJr3LVu'),
} as const;

export const SIGNATURES = [
  '3RTHombzAzmxgvQiwokw2LtvM4Nx6DgqeJfMmmu3JXDbHgVGT616Hem7y2NZs2FhejwkYeA83tQ9BBba8DjcJcA6',
  '5eoiNarUhf4jShgy2A5tJc8SsteTKxGdbkXwPWW8nANirpW2Y4CCR1Xckb7m9rN1qiD7RoNXJZzLHUPXCush61QU',
  '4w5KHXcj3fmM6p5dBt5AaFmeishiyYadNxBn41ndLCuJpWeF5dir6iKqk3NJWyHVQDJDFNPcceWs3UMaBzGhsst3',
  '4R8XpsaKs6ph7srVYob2Py5qLtkEVywe1pbZbKpQMLNPHwWhM7nxXSjHcDyYX5EqdCoq3f4RPqVf6iS1Gamb1WU',
  '3dujbEucVeJgs6E4aBZaHAMbkfyimjJwP1ij1WkDhRsityGrDCToQaCqfAqd3yRWxFBfRe7QHojeoj78vrJiT5SL',
  '4vBkop9WLRvUe1fUs7e2mnZNDht2yHiK8oW1m6aCsUzb2tFdsxMX4LYn5Am7Ue57Z8XvkuZaZJi28cboASjUkmb7',
  '5MdfxyUgGe5Kaaa46yuroX8sNZbCgNxL4CPhKcxeM7sgod8CGCTmr6s1y52u36DyZYWvEnF5iLkw1gJog2fhY8UF',
  '44spd63gbevMbwMdKoaYcusPNRPBEN2JPTkLswZXr9CrzdHZ5LrBhsqaGyk7MZ6t38JKdSY7vTUs42UDB15T2F1e',
].map(sig);

/** Pseudo-random but valid-looking signature for new mock transactions. */
export function nextSignature(seed: number): SolanaSignature {
  return SIGNATURES[seed % SIGNATURES.length]!;
}

export const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
export const fromNow = (ms: number) => new Date(Date.now() + ms).toISOString();
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

/** Decimal token amount → base-unit string (mock-only convenience; real code uses parseUnits). */
export const units = (amount: number, token: Token) => BigInt(Math.round(amount * 10 ** token.decimals)).toString();
export const money = (amount: number, token: Token) => ({ token, amount: units(amount, token) });

export interface MockPairing extends Pairing {
  url: string;
  createdAt: string;
  /** Dev scenario switcher pins a status instead of the time-based simulation. */
  pinned: boolean;
}

export interface MockState {
  version: 2;
  onboarded: boolean;
  ownerPublicKey: string | null;
  displayName: string;
  wallet: Wallet;
  balances: { tUSD: string; SOL: string };
  allowance: Allowance | null;
  contacts: Contact[];
  activity: ActivityItem[];
  approvals: Approval[];
  pairings: MockPairing[];
  /** prepare() → submit() bookkeeping: sign-request id → approval id + the message the owner must sign. */
  signRequests: Record<string, { approvalId: string; message: string }>;
  txCounter: number;
}

export function seedWallet(): Wallet {
  return {
    id: crypto.randomUUID(),
    network: 'devnet',
    program: 'swig',
    vaultAddress: ADDRESSES.vault,
    accountAddress: addr('9dX3vRrLZBeHr9WgDkVsLMRVk3JzT8yX4e6xbGQ2pT1o'),
    status: 'active',
    explorerUrl: explorerAddressUrl(ADDRESSES.vault),
  };
}

export function seedAllowance(perDay = 50, spent = 12.5): Allowance {
  return {
    token: TUSD,
    periodLimit: units(perDay, TUSD),
    periodSeconds: 86_400,
    spent: units(spent, TUSD),
    remaining: units(Math.max(0, perDay - spent), TUSD),
    resetsAt: fromNow(9 * HOUR + 14 * MIN),
    allowlistOnly: true,
    perTxLimit: null,
    state: 'active',
  };
}

function contact(name: string, address: SolanaAddress, sourceUrl: string | null, ageMs: number, aliases: string[] = []): Contact {
  return {
    id: crypto.randomUUID(),
    kind: 'person',
    name,
    aliases,
    notes: null,
    createdAt: ago(ageMs),
    addresses: [
      { id: crypto.randomUUID(), network: 'devnet', address, label: null, source: sourceUrl ? 'extension' : 'manual', sourceUrl, allowlist: 'active', createdAt: ago(ageMs) },
    ],
  };
}

export function seedContacts(): Contact[] {
  return [
    contact('Nika', ADDRESSES.nika, 'https://app.slack.com/client/T04LUNE/C07DESIGN', 3 * DAY, ['my designer']),
    contact('Giorgi', ADDRESSES.giorgi, null, 9 * DAY),
    { ...contact('Supra House', ADDRESSES.supra, 'https://supra.ge/pay', 12 * DAY), kind: 'merchant' },
  ];
}

const counterparty = (address: SolanaAddress, name: string | null): Counterparty => ({ address, name, contactId: null });

/** How the swig program reports an over-allowance transfer on the explorer. */
export const OVER_LIMIT_ERROR = 'custom program error: InsufficientFunds';

/** The prompt-injection attempt: an unknown recipient, so Lune refuses before anything is signed — no transaction exists. */
export function blockedAttack(at = ago(2 * HOUR)): ActivityItem {
  return {
    id: crypto.randomUUID(),
    at,
    status: 'failed',
    signer: 'ai_agent',
    signature: null,
    explorerUrl: null,
    type: 'blocked',
    amount: money(1000, TUSD),
    counterparty: counterparty(ADDRESSES.attacker, null),
    reason: 'destination_not_allowed',
    blockedBy: 'server',
    errorMessage: null,
    injectionSuspected: true,
  };
}

/** The AI key tried to pay a saved contact past its daily cap; the program rejected the transaction. */
export function overLimitAttempt({
  at = ago(5 * HOUR),
  signature = SIGNATURES[0]!,
  amount = 200,
  to = counterparty(ADDRESSES.nika, 'Nika'),
}: { at?: string; signature?: SolanaSignature; amount?: number; to?: Counterparty } = {}): ActivityItem {
  return {
    id: crypto.randomUUID(),
    at,
    status: 'failed',
    signer: 'ai_agent',
    signature,
    explorerUrl: explorerTxUrl(signature),
    type: 'blocked',
    amount: money(amount, TUSD),
    counterparty: to,
    reason: 'limit_exceeded',
    blockedBy: 'chain',
    errorMessage: OVER_LIMIT_ERROR,
    injectionSuspected: false,
  };
}

export function seedActivity(): ActivityItem[] {
  const base = (i: number, at: string) => ({
    id: crypto.randomUUID(),
    at,
    status: 'confirmed' as const,
    signature: SIGNATURES[i]!,
    explorerUrl: explorerTxUrl(SIGNATURES[i]!),
  });
  return [
    blockedAttack(),
    overLimitAttempt(),
    {
      ...base(1, ago(7 * HOUR)),
      signer: 'ai_agent',
      type: 'rule_run',
      rule: { id: crypto.randomUUID(), name: 'Buy $10 of SOL every morning' },
      summary: 'Bought the dip: $10 → 0.0531 SOL',
      changes: [{ token: TUSD, delta: `-${units(10, TUSD)}` }, { token: SOL, delta: units(0.0531, SOL) }],
    },
    {
      ...base(2, ago(26 * HOUR)),
      signer: 'ai_agent',
      type: 'payment',
      direction: 'outgoing',
      amount: money(12.5, TUSD),
      counterparty: counterparty(ADDRESSES.nika, 'Nika'),
      memo: 'Logo sketches',
    },
    {
      ...base(3, ago(2 * DAY)),
      signer: 'owner',
      type: 'swap',
      sold: money(40, TUSD),
      bought: money(0.2114, SOL),
    },
    {
      ...base(4, ago(3 * DAY)),
      signer: 'external',
      type: 'payment',
      direction: 'incoming',
      amount: money(250, TUSD),
      counterparty: counterparty(ADDRESSES.bank, 'Lune faucet'),
      memo: null,
    },
  ];
}

export function approvalUrl(id: string): string {
  return `${APP_URL.replace(/\/$/, '')}/approve/${id}`;
}

export function initialState(): MockState {
  return {
    version: 2,
    onboarded: false,
    ownerPublicKey: null,
    displayName: 'You',
    wallet: seedWallet(),
    balances: { tUSD: units(187.5, TUSD), SOL: units(0.2645, SOL) },
    allowance: null,
    contacts: seedContacts(),
    activity: seedActivity(),
    approvals: [],
    pairings: [],
    signRequests: {},
    txCounter: 5,
  };
}
