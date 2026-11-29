/**
 * The signed-in user's wallet: database rows + what the chain says. Shared loaders and row → contract mappers
 * live here; balances and the AI's remaining allowance always come from the chain.
 */
import type { Allowance, Holding, Me, Token, Wallet, WalletOverview, WalletSigner } from "@lune/core/contracts";
import { formatUnits } from "@lune/core/contracts";
import { chainContext, explorerUrl, getAllowance, getBalances, toAddress, type ChainContext, type OwnerKey } from "@lune/core/solana";
import { asSolanaAddress } from "@lune/core/types";
import { allowances, db, tokens, users, wallets, walletSigners } from "@lune/db";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { ApiFailure, iso } from "./http";
import { getPrices } from "./market";

export type WalletRow = typeof wallets.$inferSelect;
export type SignerRow = typeof walletSigners.$inferSelect;
export type TokenRow = typeof tokens.$inferSelect;

let context: ChainContext | undefined;
/** RPC connection + fee payer, created on first use (not at import, so builds don't need the keys). */
export const chain = () => (context ??= chainContext());
export const appUrl = () => new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");

export async function loadWallet(userId: string): Promise<WalletRow> {
  const [wallet] = await db
    .select()
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.network, chain().network), ne(wallets.status, "closed")));
  if (!wallet) throw new ApiFailure("not_found", "This account has no wallet yet");
  return wallet;
}

/** The token "dollars" means in this deployment (tUSD on devnet). */
export async function defaultToken(): Promise<TokenRow> {
  const [token] = await db.select().from(tokens).where(and(eq(tokens.network, chain().network), eq(tokens.isDefault, true)));
  if (!token) throw new Error("No default token is seeded for this network");
  return token;
}

/** The wallet's AI key: granted (`active`) or still waiting for the owner's first allowance (`pending_add`). */
export async function aiSigner(walletId: string): Promise<SignerRow> {
  const [signer] = await db
    .select()
    .from(walletSigners)
    .where(and(eq(walletSigners.walletId, walletId), eq(walletSigners.kind, "ai_agent"), inArray(walletSigners.state, ["pending_add", "active"])));
  if (!signer) throw new Error("The wallet has no AI key");
  return signer;
}

export const ownerKeyOf = (signer: SignerRow): OwnerKey =>
  signer.kind === "owner_passkey" ? { type: "passkey", publicKey: signer.publicKey } : { type: "device", publicKey: asSolanaAddress(signer.publicKey) };

export const toToken = ({ mint, symbol, name, decimals, iconUrl }: TokenRow): Token => ({ mint, symbol, name, decimals, ...(iconUrl ? { iconUrl } : {}) });

/** The mainnet mint whose market price a token follows: its own on mainnet, on devnet the one it stands for. Null = it has no market. */
export const priceMint = (token: TokenRow): string | null => token.priceMint ?? (token.network === "mainnet" ? token.mint : null);

export const toWallet = (row: WalletRow): Wallet => ({
  id: row.id,
  network: row.network,
  program: row.program,
  vaultAddress: row.vaultAddress,
  accountAddress: row.accountAddress,
  status: row.status,
  explorerUrl: explorerUrl("address", row.vaultAddress, row.network),
});

export const toSigner = (row: SignerRow): WalletSigner => ({
  id: row.id,
  kind: row.kind,
  label: row.label,
  publicKey: row.publicKey,
  state: row.state,
  createdAt: iso(row.createdAt),
});

export async function readMe(userId: string): Promise<Me> {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new ApiFailure("not_found", "No such user");
  const wallet = await loadWallet(userId);
  const signers = await db
    .select()
    .from(walletSigners)
    .where(and(eq(walletSigners.walletId, wallet.id), ne(walletSigners.state, "removed")))
    .orderBy(asc(walletSigners.createdAt));
  return {
    user: { id: user.id, displayName: user.displayName, locale: user.locale === "ka" ? "ka" : "en" },
    wallet: toWallet(wallet),
    signers: signers.map(toSigner),
  };
}

/** The other side of every swap, and where the demo money comes from: the bank (the fee payer). */
export const bankAddress = () => toAddress(chain().feePayer.publicKey);

export async function tokenByMint(mint: string): Promise<TokenRow> {
  const [token] = await db.select().from(tokens).where(eq(tokens.mint, asSolanaAddress(mint)));
  if (!token) throw new Error(`Unknown token ${mint}`);
  return token;
}

/**
 * The wallet's token for a name the user said: its own symbol, or the symbol of the mainnet token it stands for
 * ("SOL" finds tSOL on devnet). "USD" and "USDC" are the wallet's dollar token: on devnet that is tUSD, never the
 * faucet's USDC, which Lune can neither price nor trade.
 */
export async function findToken(userId: string, symbol: string): Promise<TokenRow | null> {
  const [wallet, known] = await Promise.all([loadWallet(userId), db.select().from(tokens)]);
  const said = symbol.trim().toLowerCase();
  const named = (token: TokenRow) => token.symbol.toLowerCase() === said;
  const own = known.filter((token) => token.network === wallet.network);
  if (said === "usd" || said === "usdc") return own.find((token) => token.isDefault) ?? null;
  return own.find(named) ?? own.find((token) => known.some((real) => real.mint === token.priceMint && named(real))) ?? null;
}

/**
 * What the vault holds of every token known on its network — the dollar token first, then by value — each valued at
 * the mainnet price of what it stands for. The dollar token counts as 1 USD.
 */
export async function readHoldings(wallet: WalletRow): Promise<{ token: TokenRow; holding: Holding }[]> {
  const [known, balances] = await Promise.all([db.select().from(tokens).where(eq(tokens.network, wallet.network)), getBalances(chain(), wallet.vaultAddress)]);
  const prices = await getPrices(known.flatMap((token) => (token.isDefault ? [] : (priceMint(token) ?? []))));
  return known
    .map((token) => {
      const amount = balances.find((balance) => balance.mint === token.mint)?.amount ?? 0n;
      const price = token.isDefault ? { usd: 1, change24hPct: 0 } : prices.get(priceMint(token) ?? "");
      const valueUsd = price ? Number(formatUnits(amount, token.decimals)) * price.usd : null;
      return { token, holding: { token: toToken(token), amount: amount.toString(), priceUsd: price?.usd ?? null, valueUsd, change24hPct: price?.change24hPct ?? null } };
    })
    .sort((a, b) => Number(b.token.isDefault) - Number(a.token.isDefault) || (b.holding.valueUsd ?? 0) - (a.holding.valueUsd ?? 0) || a.token.symbol.localeCompare(b.token.symbol));
}

/** GET /api/wallet: the vault's token accounts, at market value. */
export async function readOverview(userId: string): Promise<WalletOverview> {
  const wallet = await loadWallet(userId);
  const held = await readHoldings(wallet);
  const main = held.find(({ token }) => token.isDefault)?.holding;
  if (!main) throw new Error("No default token is seeded for this network");
  const holdings = held.filter(({ token, holding }) => token.isDefault || holding.amount !== "0").map(({ holding }) => holding);
  const totalUsd = holdings.reduce((total, holding) => total + (holding.valueUsd ?? 0), 0);
  // What the same holdings were worth a day ago, from each one's 24h price change.
  const change24hUsd = holdings.reduce((total, { valueUsd, change24hPct }) => (valueUsd === null || change24hPct === null ? total : total + valueUsd - valueUsd / (1 + change24hPct / 100)), 0);
  return {
    wallet: toWallet(wallet),
    balance: { token: main.token, amount: main.amount },
    portfolio: {
      totalUsd,
      change24hUsd,
      change24hPct: totalUsd - change24hUsd > 0 ? (change24hUsd / (totalUsd - change24hUsd)) * 100 : 0,
      holdings,
      updatedAt: new Date().toISOString(),
    },
  };
}

/** GET /api/allowance: the cap the owner granted (database) + what is left of it right now (chain). */
export async function readAllowance(userId: string): Promise<Allowance | null> {
  const wallet = await loadWallet(userId);
  const token = await defaultToken();
  const [granted] = await db
    .select({ allowance: allowances, aiKey: walletSigners.publicKey })
    .from(allowances)
    .innerJoin(walletSigners, eq(allowances.signerId, walletSigners.id))
    .where(and(eq(allowances.walletId, wallet.id), eq(allowances.tokenId, token.id), eq(allowances.state, "active")));
  if (!granted) return null;
  const onchain = await getAllowance(chain(), wallet.accountAddress, asSolanaAddress(granted.aiKey), token.mint);
  if (!onchain) return null;
  return {
    token: toToken(token),
    periodLimit: onchain.perPeriod.toString(),
    periodSeconds: onchain.periodSeconds,
    spent: (onchain.perPeriod - onchain.remaining).toString(),
    remaining: onchain.remaining.toString(),
    resetsAt: onchain.resetsAt?.toISOString() ?? null,
    allowlistOnly: granted.allowance.allowlistOnly,
    perTxLimit: granted.allowance.perTxLimit?.toString() ?? null,
    state: granted.allowance.state,
  };
}
