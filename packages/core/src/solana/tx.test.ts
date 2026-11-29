import { expect, test } from "bun:test";
import { Connection, Keypair, PublicKey, SendTransactionError, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { z } from "zod";
import { base58Encode } from "../types";
import type { ChainContext } from "./context";
import { describeFailure, sendTransaction, UnconfirmedError } from "./tx";

test("a refusal by the smart account is told apart from a transaction that merely failed", () => {
  // Over the AI key's recurring limit: Swig answers with the built-in InsufficientFunds.
  expect(describeFailure({ InstructionError: [2, "InsufficientFunds"] })).toMatchObject({ reason: "limit_exceeded", refused: true });
  // Not what the key's role allows (3006), over a destination limit (3032).
  for (const code of [3006, 3010, 3011, 3031, 3032]) expect(describeFailure({ InstructionError: [2, { Custom: code }] })).toMatchObject({ reason: "other", refused: true });
  // The token program short of tokens (1), a stale blockhash, anything unknown: failures, nobody's attack.
  for (const error of [{ InstructionError: [3, { Custom: 1 }] }, { InstructionError: [0, "AccountNotFound"] }, "BlockhashNotFound", null]) {
    expect(describeFailure(error)).toMatchObject({ reason: "other", refused: false });
  }
  expect(describeFailure({ InstructionError: [2, { Custom: 3006 }] }).message).toBe('{"InstructionError":[2,{"Custom":3006}]}');
});

// ── sendTransaction against an RPC that answers as told ──────────────────────

const requestSchema = z.object({ id: z.unknown(), method: z.string(), params: z.array(z.unknown()).default([]) });
/** What the RPC answers to one call: a result, `refuse` (a JSON-RPC error) or `lose` (no answer at all). */
type Answer = { result: unknown } | "refuse" | "lose";
const at = (value: unknown) => ({ result: { context: { slot: 1 }, value } });
const confirmed = (err: unknown = null) => at([{ slot: 1, confirmations: 1, err, confirmationStatus: "confirmed" }]);
const unseen = at([null]);

/** A chain whose RPC answers each call with what `answer` says, and the calls it got. `history` = the lookup that searches the chain's history. */
function chainThat(answer: (method: string, history: boolean, nth: number) => Answer) {
  const calls: string[] = [];
  const rpc = async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const { id, method, params } = requestSchema.parse(JSON.parse(String(init?.body)));
    const history = method === "getSignatureStatuses" && JSON.stringify(params[1] ?? {}).includes("searchTransactionHistory");
    const name = history ? `${method}:history` : method;
    calls.push(name);
    const said = answer(method, history, calls.filter((call) => call === name).length);
    if (said === "lose") throw new Error("socket hang up");
    const body = said === "refuse" ? { error: { code: -32003, message: "Transaction signature verification failure" } } : said;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, ...body }), { headers: { "content-type": "application/json" } });
  };
  const connection = new Connection("http://rpc.test", { commitment: "confirmed", fetch: Object.assign(rpc, { preconnect: fetch.preconnect }) });
  const feePayer = Keypair.generate();
  const tx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: feePayer.publicKey,
      recentBlockhash: PublicKey.default.toBase58(),
      instructions: [SystemProgram.transfer({ fromPubkey: feePayer.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 })],
    }).compileToV0Message(),
  );
  tx.sign([feePayer]);
  const [signed] = tx.signatures;
  if (!signed) throw new Error("unsigned");
  const ctx: ChainContext = { connection, feePayer, network: "devnet" };
  return { ctx, tx, calls, signature: base58Encode(signed) };
}

/** The calls every send makes besides the broadcast and the status lookups. */
const routine = (method: string): Answer | null => {
  if (method === "simulateTransaction") return at({ err: null, logs: [], accounts: null, unitsConsumed: 0, returnData: null });
  if (method === "getLatestBlockhash") return at({ blockhash: PublicKey.default.toBase58(), lastValidBlockHeight: 100 });
  return null;
};

test("the signature is known and handed over before anything is sent; a broadcast whose answer is lost is not read as 'not sent'", async () => {
  const noted: string[] = [];
  const chain = chainThat((method) => routine(method) ?? (method === "sendTransaction" ? "lose" : confirmed()));
  const outcome = await sendTransaction(chain.ctx, chain.tx, {
    beforeSend: async (signature) => {
      noted.push(`${signature} before ${chain.calls.filter((call) => call === "sendTransaction").length} broadcasts`);
    },
  });
  expect(outcome).toMatchObject({ status: "confirmed", signature: chain.signature });
  expect(noted).toEqual([`${chain.signature} before 0 broadcasts`]);
});

test("a node that refuses the transaction outright has not sent it: that error is the caller's", async () => {
  const chain = chainThat((method) => routine(method) ?? (method === "sendTransaction" ? "refuse" : unseen));
  await expect(sendTransaction(chain.ctx, chain.tx)).rejects.toBeInstanceOf(SendTransactionError);
  expect(chain.calls).not.toContain("getSignatureStatuses");
});

test("blockhash expired and no trace in the chain's history: it did not land and cannot", async () => {
  const chain = chainThat((method) => routine(method) ?? (method === "sendTransaction" ? { result: "sent" } : method === "getBlockHeight" ? { result: 101 } : unseen));
  const error = await sendTransaction(chain.ctx, chain.tx, { skipPreflight: true }).catch((thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(UnconfirmedError);
  expect(error).toMatchObject({ signature: chain.signature, expired: true });
  expect(chain.calls).toContain("getSignatureStatuses:history");
});

test("blockhash expired but the last look could not be made: nobody knows, so it may have landed", async () => {
  const chain = chainThat((method, history) => routine(method) ?? (history ? "lose" : method === "sendTransaction" ? { result: "sent" } : method === "getBlockHeight" ? { result: 101 } : unseen));
  const error = await sendTransaction(chain.ctx, chain.tx, { skipPreflight: true }).catch((thrown: unknown) => thrown);
  expect(error).toMatchObject({ signature: chain.signature, expired: false });
});

test("not seen when the wait ended, but in the chain's history after all: that is its outcome", async () => {
  const refusal = { InstructionError: [2, "InsufficientFunds"] };
  const chain = chainThat((method, history) => routine(method) ?? (history ? confirmed(refusal) : method === "sendTransaction" ? { result: "sent" } : method === "getBlockHeight" ? { result: 101 } : unseen));
  expect(await sendTransaction(chain.ctx, chain.tx, { skipPreflight: true })).toMatchObject({ status: "failed", signature: chain.signature, failure: { reason: "limit_exceeded", refused: true } });
});
