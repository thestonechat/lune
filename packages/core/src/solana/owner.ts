/**
 * Owner actions. Owner keys never reach the server, so every one is build → client signs → submit:
 *
 *   const challenge = await buildOwnerAction(ctx, request);        // server; persist `challenge`
 *   // client: device key signs the message bytes · passkey signs the WebAuthn challenge
 *   const outcome = await submitOwnerAction(ctx, request, challenge, proof);
 *
 * Every action is one Swig instruction, so both owner key types can authorize all of them:
 * A device (ed25519) owner is a transaction signer: it signs the whole transaction message.
 * A passkey (secp256r1) owner signs a hash of the Swig instruction (data + accounts + slot + counter); the
 * secp256r1 precompile verifies it on-chain. Valid for ~2000 slots (≈13 min) from `challenge.slot`.
 */
import { PublicKey, VersionedMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import {
  Actions,
  createEd25519AuthorityInfo,
  getAddAuthorityInstructions,
  getRemoveAuthorityInstructions,
  getSignInstructions,
  getUpdateAuthorityInstructions,
  secp256r1DerToRawSignature,
  updateAuthorityReplaceAllActions,
  type SigningResult,
  type SwigInstructionOptions,
} from "@swig-wallet/classic";
import type { PasskeyAssertion } from "../contracts/signing";
import type { SolanaAddress } from "../types";
import { aiRoleActions, authorityInfo, findRole, loadAccount, readLimits, swapInstructions, toSlots, transferInstructions, type LoadedAccount, type OwnerKey, type Swap, type Transfer } from "./account";
import type { ChainContext } from "./context";
import { buildTransaction, sendTransaction, type SendOptions, type TxOutcome } from "./tx";

export type OwnerAction =
  /**
   * Grant the AI key its allowance for a token (creates the AI role), or change the amount / period — and name the
   * tokens it may sell on its own (`sells`, the whole list each time): those it can hand to the bank, nobody else.
   * Three of them still fit a passkey's instruction, a browser's extra clientDataJSON key included; a fourth does not.
   * Changing it starts a fresh spending window — for every token the AI has an allowance for.
   */
  | { kind: "set_allowance"; aiKey: SolanaAddress; mint: SolanaAddress; perPeriod: bigint; periodSeconds: number; sells: SolanaAddress[] }
  /** Give another device full owner access (e.g. the phone's passkey). */
  | { kind: "add_owner"; owner: OwnerKey }
  /** Remove a role by id. The account's first owner (role 0) can never be removed. */
  | { kind: "remove_signer"; roleId: number }
  /** An owner-authorized transfer: no allowance applies. */
  | ({ kind: "transfer" } & Transfer)
  /** An owner-authorized swap with the bank: both sides in the one transaction. */
  | ({ kind: "swap" } & Swap);

export type OwnerRequest = { account: SolanaAddress; owner: OwnerKey; action: OwnerAction };

/** What the client has to sign. JSON-safe, so it can be stored with the approval between the two calls. */
export type OwnerChallenge =
  /** base64 of a serialized transaction message — sign exactly these bytes with the device key. */
  | { type: "device"; message: string }
  /** base64url WebAuthn challenge (32 bytes) + the slot it is bound to. */
  | { type: "passkey"; challenge: string; slot: number };

export type OwnerProof =
  /** base64 of the 64-byte ed25519 signature. */
  | { type: "device"; signature: string }
  /** `response` of the WebAuthn assertion (base64url fields). */
  | { type: "passkey"; assertion: PasskeyAssertion["response"] };

/**
 * `authorize` builds the one Swig instruction the acting owner has to authorize (preceded by the secp256r1
 * precompile instruction for a passkey). `setup` runs before it and `after` after it, outside the smart account.
 */
type Plan = { setup: TransactionInstruction[]; authorize: (options: SwigInstructionOptions) => Promise<TransactionInstruction[]>; after: TransactionInstruction[] };

/** An action that is its one Swig instruction and nothing around it. */
const alone = (authorize: Plan["authorize"]): Plan => ({ setup: [], authorize, after: [] });

function plan(ctx: ChainContext, { swig, vault }: LoadedAccount, roleId: number, action: OwnerAction): Plan {
  switch (action.kind) {
    case "add_owner":
      return alone((o) => getAddAuthorityInstructions(swig, roleId, authorityInfo(action.owner), Actions.set().all().get(), o));
    case "remove_signer":
      return alone((o) => getRemoveAuthorityInstructions(swig, roleId, action.roleId, o));
    case "transfer":
    case "swap": {
      const { setup, inner, after } = action.kind === "transfer" ? transferInstructions(ctx, vault, action) : swapInstructions(ctx, vault, action);
      return { setup, authorize: (o) => getSignInstructions(swig, roleId, inner, false, o), after };
    }
    case "set_allowance": {
      const aiKey = new PublicKey(action.aiKey);
      const mint = new PublicKey(action.mint);
      const aiRole = swig.findRolesByEd25519SignerPk(aiKey)[0];
      // Swig only accepts unspent limits when a role's actions are written, so the role is replaced as a whole:
      // the AI's limits for other tokens are kept, and every window starts fresh.
      const kept = aiRole ? readLimits(aiRole).filter((limit) => !limit.mint.equals(mint)) : [];
      const limits = [...kept, { mint, recurringAmount: action.perPeriod, window: toSlots(action.periodSeconds) }];
      const actions = aiRoleActions(limits, action.sells.map((sold) => new PublicKey(sold)), ctx.feePayer.publicKey);
      return alone((o) =>
        aiRole
          ? getUpdateAuthorityInstructions(swig, roleId, aiRole.id, updateAuthorityReplaceAllActions(actions), o)
          : getAddAuthorityInstructions(swig, roleId, createEd25519AuthorityInfo(aiKey), actions, o),
      );
    }
  }
}

async function planFor(ctx: ChainContext, { account, owner, action }: OwnerRequest): Promise<Plan> {
  const loaded = await loadAccount(ctx, account);
  return plan(ctx, loaded, findRole(loaded.swig, owner).id, action);
}

export async function buildOwnerAction(ctx: ChainContext, request: OwnerRequest): Promise<OwnerChallenge> {
  const { setup, authorize, after } = await planFor(ctx, request);
  const payer = ctx.feePayer.publicKey;

  if (request.owner.type === "device") {
    const tx = await buildTransaction(ctx, [...setup, ...(await authorize({ payer })), ...after]);
    return { type: "device", message: Buffer.from(tx.message.serialize()).toString("base64") };
  }

  // Build once with a throwaway signature to learn the hash the passkey has to sign.
  const slot = await ctx.connection.getSlot();
  const hashes: Uint8Array[] = [];
  await authorize({
    payer,
    currentSlot: BigInt(slot),
    signingFn: async (hash) => {
      hashes.push(hash);
      return { signature: new Uint8Array(64) };
    },
  });
  const [hash] = hashes;
  if (!hash) throw new Error("The account did not ask for a passkey signature");
  return { type: "passkey", challenge: Buffer.from(hash).toString("base64url"), slot };
}

/** Swig's WebAuthn authentication kind that carries clientDataJSON byte for byte. (The SDK only builds kind 1.) */
const RAW_CLIENT_DATA_JSON = 2;

const u16 = (value: number) => {
  const bytes = Buffer.alloc(2);
  bytes.writeUInt16LE(value);
  return bytes;
};

/**
 * Turns a WebAuthn assertion into what the Swig instruction and the secp256r1 precompile expect.
 *
 * The program gets clientDataJSON exactly as the browser produced it: it reads `type` and `challenge` out of it and
 * hashes the bytes as they are, whatever else is in there and in whatever order. The SDK's `getWebAuthnPrefix` works
 * the other way round — the program rebuilds the JSON from four known fields — which fails (error 3026) whenever a
 * browser adds a field of its own, as the WebAuthn spec allows and Chrome does at random ("other_keys_can_be_added_here").
 */
async function webauthnSignature({ authenticatorData, clientDataJSON, signature }: PasskeyAssertion["response"]): Promise<SigningResult> {
  const authData = Buffer.from(authenticatorData, "base64url");
  const clientData = Buffer.from(clientDataJSON, "base64url");
  const clientDataHash = Buffer.from(await crypto.subtle.digest("SHA-256", clientData));
  return {
    // WebAuthn returns DER; the precompile wants raw r‖s with low S.
    signature: secp256r1DerToRawSignature(Buffer.from(signature, "base64url")),
    // What the authenticator actually signed.
    message: Buffer.concat([authData, clientDataHash]),
    prefix: Buffer.concat([u16(RAW_CLIENT_DATA_JSON), u16(authData.length), authData, u16(clientData.length), clientData]),
  };
}

export async function submitOwnerAction(
  ctx: ChainContext,
  request: OwnerRequest,
  challenge: OwnerChallenge,
  proof: OwnerProof,
  options: Pick<SendOptions, "beforeSend"> = {},
): Promise<TxOutcome> {
  if (challenge.type === "device" && proof.type === "device" && request.owner.type === "device") {
    const tx = new VersionedTransaction(VersionedMessage.deserialize(Buffer.from(challenge.message, "base64")));
    tx.sign([ctx.feePayer]);
    tx.addSignature(new PublicKey(request.owner.publicKey), Buffer.from(proof.signature, "base64"));
    return sendTransaction(ctx, tx, options);
  }
  if (challenge.type === "passkey" && proof.type === "passkey" && request.owner.type === "passkey") {
    const { setup, authorize, after } = await planFor(ctx, request);
    const signed = await webauthnSignature(proof.assertion);
    const authorized = await authorize({
      payer: ctx.feePayer.publicKey,
      currentSlot: BigInt(challenge.slot),
      signingFn: async (hash) => {
        if (Buffer.from(hash).toString("base64url") !== challenge.challenge) {
          throw new Error("The account changed after this action was prepared — prepare it again");
        }
        return signed;
      },
    });
    // The precompile instruction must sit directly before the Swig instruction, so nothing goes in between.
    const tx = await buildTransaction(ctx, [...setup, ...authorized, ...after]);
    tx.sign([ctx.feePayer]);
    return sendTransaction(ctx, tx, options);
  }
  throw new Error("Owner key, challenge and proof are of different types");
}
