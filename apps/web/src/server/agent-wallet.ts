/**
 * The agent's wallet, for real: the `WalletProvider` its tools call, on the chain and the database.
 * Reads are the same ones the app shows. Acting calls go through payments.ts / trading.ts / rules.ts, which decide
 * what the AI key may do on its own — nothing here, and nothing the model says, widens that.
 */
import type { WalletProvider } from "@lune/agent";
import { agentRuns, db } from "@lune/db";
import { desc, eq } from "drizzle-orm";
import { readActivity } from "./activity";
import { readApproval } from "./approvals";
import { listContacts } from "./contacts";
import { ApiFailure } from "./http";
import { payAsAgent } from "./payments";
import { listRules, requestRule, setRuleStatus } from "./rules";
import { quoteSwapNamed, swapAsAgent } from "./trading";
import { chain, findToken, readAllowance, readOverview, toToken } from "./wallet";

const HISTORY_MAX = 30;

/** The wallet as one conversation's tools see it, so what they start can be traced to the run that asked. */
export function walletFor(conversationId: string): WalletProvider {
  /**
   * The run now driving the conversation: an approval it asks for follows the owner's decision in its chat.
   * The idempotency key of anything that moves money is the tool call in its conversation, never the run: a call
   * whose result was not stored is made again by the NEXT run, and must still be the same call. Tool call ids are
   * the runtime's own (`call_<uuid>`), one per call.
   */
  const acting = async (toolCallId: string) => {
    const [run] = await db.select({ id: agentRuns.id }).from(agentRuns).where(eq(agentRuns.conversationId, conversationId)).orderBy(desc(agentRuns.createdAt)).limit(1);
    return { origin: { agentRunId: run?.id ?? null }, idempotencyKey: `${conversationId}:${toolCallId}` };
  };

  return {
    getOverview: readOverview,
    getAllowance: readAllowance,
    getHistory: async (userId, limit) => (await readActivity(userId, undefined, Math.min(Math.max(limit, 1), HISTORY_MAX))).items,

    async listContacts(userId) {
      const contacts = await listContacts(userId);
      return contacts.flatMap(({ id, name, aliases, kind, addresses }) => {
        // Only addresses the owner has confirmed, on the wallet's network: these are the ones the AI key may pay.
        const payable = addresses.filter((address) => address.allowlist === "active" && address.network === chain().network).map((address) => address.address);
        return payable.length ? [{ id, name, aliases, kind, addresses: payable }] : [];
      });
    },

    async findToken(userId, symbol) {
      const token = await findToken(userId, symbol);
      return token ? toToken(token) : null;
    },

    async pay(userId, request) {
      const { origin, idempotencyKey } = await acting(request.idempotencyKey);
      return payAsAgent(userId, { ...request, idempotencyKey }, origin);
    },

    quoteSwap: quoteSwapNamed,
    async swap(userId, request) {
      const { origin, idempotencyKey } = await acting(request.idempotencyKey);
      return swapAsAgent(userId, { ...request, idempotencyKey }, origin);
    },

    listRules,
    async requestRule(userId, request) {
      const { origin, idempotencyKey } = await acting(request.idempotencyKey);
      return requestRule(userId, request, { agentRunId: origin.agentRunId, requestKey: idempotencyKey });
    },
    pauseRule: (userId, ruleId) => setRuleStatus(userId, ruleId, "pause"),

    getApproval: (userId, approvalId) =>
      readApproval(userId, approvalId).catch((error: unknown) => {
        if (error instanceof ApiFailure && error.code === "not_found") return null;
        throw error;
      }),
  };
}
