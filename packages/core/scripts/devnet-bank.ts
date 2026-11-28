/**
 * Devnet "bank": a funded wallet that issues our test tokens and is the other side of every swap, plus the treasury
 * that collects Lune's swap fee.
 *
 *   bun run bank            # create/load bank, airdrop SOL, create the mints and the bank's stock, the treasury and its token accounts, print status
 *   bun run bank status     # balances only
 *
 * tUSD is the test dollar. The others stand in for mainnet tokens and are priced as them (`tokens.price_mint`); each
 * has the decimals of the real one. Keys live in .keys/ (gitignored). RPC from SOLANA_RPC_URL (Helius devnet) or public devnet.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { createMint, getAssociatedTokenAddressSync, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const KEYS_DIR = new URL("../../../.keys/", import.meta.url).pathname;
/** `supply` is what the bank holds to trade with, in whole tokens. */
const TOKENS = [
  { symbol: "tUSD", decimals: 6, supply: 1_000_000n },
  { symbol: "tSOL", decimals: 9, supply: 1_000_000n },
  { symbol: "tBTC", decimals: 8, supply: 10_000n },
  { symbol: "tETH", decimals: 8, supply: 100_000n },
  { symbol: "tJUP", decimals: 6, supply: 100_000_000n },
  { symbol: "tBONK", decimals: 5, supply: 1_000_000_000_000n },
] as const;
type TestToken = (typeof TOKENS)[number];
const MIN_SOL = 1;

const connection = new Connection(RPC, "confirmed");

function loadOrCreateKeypair(name: string): Keypair {
  const path = `${KEYS_DIR}${name}.json`;
  if (existsSync(path)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
  mkdirSync(KEYS_DIR, { recursive: true });
  const kp = Keypair.generate();
  writeFileSync(path, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  console.log(`Created ${name} keypair → .keys/${name}.json`);
  return kp;
}

async function solBalance(pk: PublicKey) {
  return (await connection.getBalance(pk)) / LAMPORTS_PER_SOL;
}

async function ensureSol(bank: Keypair) {
  const bal = await solBalance(bank.publicKey);
  if (bal >= MIN_SOL) return;
  try {
    const sig = await connection.requestAirdrop(bank.publicKey, 2 * LAMPORTS_PER_SOL);
    await connection.confirmTransaction(sig, "confirmed");
    console.log("Airdropped 2 SOL");
  } catch (e) {
    console.log(`Airdrop failed (${(e as Error).message.split("\n")[0]}).`);
    console.log(`→ Use https://faucet.solana.com (sign in with GitHub) and send devnet SOL to ${bank.publicKey.toBase58()}`);
  }
}

const mintKeyFile = ({ symbol }: TestToken) => `${symbol.toLowerCase()}-mint`;

/** The token's mint and the bank's stock of it (the bank is the mint authority), then the treasury's account for fees in it. */
async function ensureToken(bank: Keypair, treasury: PublicKey, token: TestToken): Promise<void> {
  const mintKp = loadOrCreateKeypair(mintKeyFile(token));
  if (!(await connection.getAccountInfo(mintKp.publicKey))) {
    await createMint(connection, bank, bank.publicKey, null, token.decimals, mintKp);
    console.log(`Created ${token.symbol} mint ${mintKp.publicKey.toBase58()}`);
    const ata = await getOrCreateAssociatedTokenAccount(connection, bank, mintKp.publicKey, bank.publicKey);
    await mintTo(connection, bank, mintKp.publicKey, ata.address, bank, token.supply * 10n ** BigInt(token.decimals));
    console.log(`Minted ${token.supply.toLocaleString()} ${token.symbol} to bank`);
  }
  await getOrCreateAssociatedTokenAccount(connection, bank, mintKp.publicKey, treasury);
}

async function status(bank: Keypair) {
  console.log(`\nRPC:   ${RPC.replace(/api-key=.*/, "api-key=***")}`);
  console.log(`Bank:  ${bank.publicKey.toBase58()}`);
  console.log(`SOL:   ${await solBalance(bank.publicKey)}`);
  const treasury = existsSync(`${KEYS_DIR}treasury.json`) ? loadOrCreateKeypair("treasury").publicKey : null;
  if (treasury) console.log(`Treasury: ${treasury.toBase58()}  (swap fees; LUNE_TREASURY_ADDRESS)`);
  for (const token of TOKENS) {
    if (!existsSync(`${KEYS_DIR}${mintKeyFile(token)}.json`)) continue;
    const mint = loadOrCreateKeypair(mintKeyFile(token)).publicKey;
    if (!(await connection.getAccountInfo(mint))) continue;
    const held = async (owner: PublicKey) => {
      const balance = await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, owner)).catch(() => null);
      return balance?.value.uiAmountString ?? "0";
    };
    console.log(`${token.symbol.padEnd(6)} ${mint.toBase58()}  bank ${await held(bank.publicKey)}${treasury ? `  treasury ${await held(treasury)}` : ""}`);
  }
  console.log(`Explorer: https://explorer.solana.com/address/${bank.publicKey.toBase58()}?cluster=devnet`);
}

const bank = loadOrCreateKeypair("bank");
if (process.argv[2] !== "status") {
  await ensureSol(bank);
  if ((await solBalance(bank.publicKey)) > 0.05) {
    const treasury = loadOrCreateKeypair("treasury").publicKey;
    for (const token of TOKENS) await ensureToken(bank, treasury, token);
  } else console.log("Not enough SOL to create the mints yet — fund the bank, then rerun.");
}
await status(bank);
