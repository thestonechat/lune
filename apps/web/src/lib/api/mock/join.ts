/**
 * MOCK LAYER — "I already have Lune" (POST /api/join/passkey-options, /api/join, GET /api/join/status, /api/join/:code
 * and its accept/reject) with the server's shapes and error codes. One demo user plays both devices.
 */
import { JOIN_CODE_ALPHABET, type JoinStatus, type PairingStatus } from "@lune/core/contracts";
import type { ApiClient } from "../client";
import { ApiError } from "../errors";
import { createOwnerApproval } from "./actions";
import { WALLET, ahead, durations, passkeySigner } from "./data";
import { commit, delay, freshDb, getDb, mockSession, uid, type MockJoin } from "./store";

const gone = () => new ApiError("expired", "This code has expired or was already used. Ask for a new one on the new device.");
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => JOIN_CODE_ALPHABET[b & 31]).join("");

/** Same rules as the server: an owner's approval decides once accepted; before that the script or the clock does. */
export function joinStatusOf(j: MockJoin): PairingStatus {
  if (j.rejected) return "rejected";
  if (j.approvalId) {
    const status = getDb().approvals.find((a) => a.id === j.approvalId)?.status;
    return status === "executed" ? "completed" : status === "rejected" || status === "failed" ? "rejected" : status === "expired" ? "expired" : "claimed";
  }
  const waited = Date.now() - Date.parse(j.createdAt);
  if (j.script && waited >= j.script.acceptAfterMs) {
    return j.script.signAfterMs !== null && waited >= j.script.acceptAfterMs + j.script.signAfterMs ? "completed" : "claimed";
  }
  return Date.parse(j.expiresAt) < Date.now() ? "expired" : "pending";
}

/** A request as the owner sees it (the server's `joinBy`): expired before anyone accepted = gone. */
function ownerView(code: string) {
  const j = getDb().joins[code];
  if (!j) throw gone();
  const status = joinStatusOf(j);
  if (status === "expired" && !j.approvalId) throw gone();
  return {
    id: code,
    status,
    device: { label: j.label, kind: "owner_passkey" as const, publicKey: j.publicKey },
    createdAt: j.createdAt,
    expiresAt: j.expiresAt,
    approvalId: j.approvalId,
    cancelled: j.cancelled,
  };
}

/** A pending request; the dev switcher passes a `script` to play the owner. */
export function seedJoin(code: string, token: string, patch: Partial<MockJoin> = {}): MockJoin {
  const join: MockJoin = {
    token,
    label: "Chrome on Mac",
    publicKey: "02a1c3e5f7091b2d3f5e7a9c1b3d5f7091a2c4e6f8a0b2d4f6e8a0c2e4f6a8b0c2",
    createdAt: new Date().toISOString(),
    expiresAt: ahead(10 * durations.MIN),
    rejected: false,
    approvalId: null,
    script: null,
    sessionIssued: false,
    ...patch,
  };
  commit((d) => void (d.joins[code] = join));
  return join;
}

export const joinMock: Pick<ApiClient, "joinPasskeyOptions" | "createJoin" | "getJoinStatus" | "cancelJoin" | "getJoin" | "acceptJoin" | "rejectJoin"> = {
  async joinPasskeyOptions() {
    await delay(200);
    return { challenge: "bW9jaw", rp: { name: "Lune" }, user: { id: "bW9jaw", name: "Lune wallet", displayName: "Lune wallet" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }] };
  },
  async createJoin({ label }) {
    await delay(500);
    const code = newCode();
    // Tapped in the app (not a scenario): the mock owner accepts after 3s and signs 4s later.
    const join = seedJoin(code, `mock_join_${uid().replaceAll("-", "")}`, { label, script: { acceptAfterMs: 3000, signAfterMs: 4000 } });
    return { code, url: `${window.location.origin}/link/${code}`, joinToken: join.token, publicKey: join.publicKey, expiresAt: join.expiresAt };
  },
  async getJoinStatus(joinToken): Promise<JoinStatus> {
    await delay(250);
    const entry = Object.entries(getDb().joins).find(([, j]) => j.token === joinToken);
    if (!entry) throw new ApiError("not_found", "No such request");
    const [, j] = entry;
    const status = joinStatusOf(j);
    const wallet = status === "claimed" || status === "completed" ? { displayName: getDb().me?.user.displayName ?? "Stonechat", vaultAddress: WALLET.vaultAddress } : undefined;
    if (status !== "completed" || j.sessionIssued) return { status, session: null, wallet, cancelled: j.cancelled };
    commit((d) => {
      j.sessionIssued = true;
      // This device is now an owner of the demo wallet.
      d.me ??= freshDb().me;
      d.me?.signers.push(passkeySigner(uid(), j.label, new Date().toISOString()));
    });
    return { status, session: mockSession(), wallet };
  },
  async cancelJoin(joinToken) {
    await delay(300);
    const j = Object.values(getDb().joins).find((x) => x.token === joinToken);
    if (!j) throw new ApiError("not_found", "No such request");
    const status = joinStatusOf(j);
    if (status === "completed") throw new ApiError("conflict", "An owner has already added this device to their wallet");
    if (status !== "pending" && status !== "claimed") return { status, session: null };
    commit((d) => {
      j.rejected = true;
      j.cancelled = true;
      const approval = d.approvals.find((a) => a.id === j.approvalId);
      if (approval) Object.assign(approval, { status: "rejected", error: "The device withdrew its request." });
    });
    return { status: "rejected", session: null, cancelled: true };
  },
  async getJoin(code) {
    await delay(250);
    return ownerView(code);
  },
  async acceptJoin(code, signer) {
    await delay(400);
    const view = ownerView(code);
    if (view.status === "rejected") throw new ApiError("conflict", "This request was rejected");
    const j = getDb().joins[code];
    if (!j.approvalId) {
      const reason = `A device asked to join this wallet. Approve only if you started this yourself, just now, on your own device: it gets full control of your money. It calls itself "${j.label}".`;
      const approval = createOwnerApproval({ kind: "add_signer", signerKind: "owner_passkey", label: j.label, publicKey: j.publicKey, requestedByNewDevice: true }, reason);
      commit(() => void (j.approvalId = approval.id));
    }
    const approval = structuredClone(getDb().approvals.find((a) => a.id === j.approvalId)!);
    // As the server: with a signer, the sign request too (what `prepareApproval` answers).
    const sign = signer && approval.status === "pending" ? { type: "passkey" as const, id: uid(), options: { challenge: "bW9jaw", allowCredentials: [] }, expiresAt: ahead(durations.MIN) } : undefined;
    return { ...ownerView(code), approval, sign };
  },
  async rejectJoin(code) {
    await delay(300);
    const view = ownerView(code);
    if (view.status !== "pending" && view.status !== "claimed") throw new ApiError("conflict", `This request is already ${view.status}`);
    commit(() => {
      const j = getDb().joins[code];
      j.rejected = true;
      const approval = getDb().approvals.find((a) => a.id === j.approvalId);
      if (approval) approval.status = "rejected";
    });
    return ownerView(code);
  },
};
