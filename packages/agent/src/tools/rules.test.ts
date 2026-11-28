/** What the agent can and cannot do with rules, approvals and swap quotes, on the mock wallet. */
import { expect, spyOn, test } from "bun:test";
import type { Approval, SwapQuote } from "@lune/core/contracts";
import { approvalState, describeRule } from "../describe";
import { mockWallet } from "../wallet/mock";
import type { WalletProvider } from "../wallet/provider";
import type { Widget } from "../widgets";
import type { AgentTool, ToolResult } from "./registry";
import { createRuleTool, listRulesTool, pauseRuleTool } from "./rules";
import { explainTransactionTool, quoteSwapTool } from "./wallet";

// The mock wallet prices its tSOL from the live market; without the network it simply has no price.
spyOn(globalThis, "fetch").mockRejectedValue(new Error("tests run offline"));

/** Runs a tool the way the loop does, and collects what it put in front of the user. */
async function run(
  tool: AgentTool,
  args: Record<string, string | number>,
  wallet: WalletProvider = mockWallet,
): Promise<{ result: ToolResult; approvals: Approval[]; widgets: Widget[] }> {
  const call = tool.parse(args);
  if (!call.ok) throw new Error(call.error);
  const approvals: Approval[] = [];
  const widgets: Widget[] = [];
  const result = await call.run({
    userId: "00000000-0000-4000-8000-0000000000ff",
    conversationId: "c",
    runId: "r",
    toolCallId: crypto.randomUUID(),
    signal: new AbortController().signal,
    wallet,
    toolOutputs: [],
    show: (widget) => void widgets.push(widget),
    requestApproval: (approval) => void approvals.push(approval),
  });
  return { result, approvals, widgets };
}

test("asking for a rule files an approval with the exact terms and starts nothing", async () => {
  const before = await mockWallet.listRules("u");
  const { result, approvals } = await run(createRuleTool, { kind: "dca", amount: 10, token: "sol", every: "week", every_count: 2 });
  expect(approvals).toHaveLength(1);
  expect(approvals[0]?.payload).toMatchObject({
    kind: "create_rule",
    name: "Buy 10 tUSD of tSOL every 2 weeks",
    params: { kind: "dca", spend: { amount: "10000000" }, buy: { symbol: "tSOL" }, everySeconds: 1_209_600 },
  });
  expect(result.content).toStartWith("NOT ACTIVE YET");
  expect(await mockWallet.listRules("u")).toEqual(before);
});

test("a recurring payment only goes to a saved contact", async () => {
  const stranger = await run(createRuleTool, { kind: "recurring_pay", amount: 5, to: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", every: "month" });
  expect(stranger.approvals).toHaveLength(0);
  const contact = await run(createRuleTool, { kind: "recurring_pay", amount: 5, to: "mom", every: "month" });
  expect(contact.approvals[0]?.payload).toMatchObject({ kind: "create_rule", name: "Pay Mariam 5 tUSD every month" });
});

test("a daily brief is a rule too: named from its hour, asked of the owner once, and it takes no amount", async () => {
  const { approvals } = await run(createRuleTool, { kind: "brief", at: "8:00" });
  expect(approvals[0]?.payload).toEqual({ kind: "create_rule", name: "Morning brief · every day at 8:00", params: { kind: "brief", at: "08:00" } });
  expect(describeRule({ kind: "brief", at: "19:30" })).toBe("Daily brief · every day at 19:30");
  expect(createRuleTool.parse({ kind: "brief", at: "25:00" }).ok).toBe(false);
});

test("an approval is explained from its own simulation, and one that is not the user's is not found", async () => {
  const { approvals } = await run(createRuleTool, { kind: "price_trigger", amount: 20, token: "SOL", side: "buy", when: "below", price: 60 });
  const explained = await run(explainTransactionTool, { approval_id: `http://localhost:3000/approve/${approvals[0]?.id}` });
  expect(explained.result.content).toContain("Buy 20 tUSD of tSOL when it goes below $60");
  const unknown = await run(explainTransactionTool, { approval_id: crypto.randomUUID() });
  expect(unknown.result.summary).toBe("Looked for the request and found nothing");
});

test("a rule is paused by name, once", async () => {
  const listed = await run(listRulesTool, {});
  expect(listed.widgets).toHaveLength(1);
  const paused = await run(pauseRuleTool, { rule: "sol every week" });
  expect(paused.widgets[0]).toMatchObject({ type: "rule", rule: { status: "paused", nextRunAt: null } });
  expect((await run(pauseRuleTool, { rule: "sol every week" })).widgets).toHaveLength(0);
});

test("the model is told where an approval stands, in words it cannot misread", async () => {
  const { approvals } = await run(createRuleTool, { kind: "dca", amount: 1, token: "SOL", every: "minute" });
  const [pending] = approvals;
  if (!pending) throw new Error("no approval");
  const now = new Date();
  if (pending.payload.kind !== "create_rule" || pending.payload.params.kind !== "dca") throw new Error("not a DCA rule");
  expect(describeRule({ ...pending.payload.params, everySeconds: 5_400 })).toBe("Buy 1 tUSD of tSOL every 90 minutes");
  expect(approvalState(pending, now)).toStartWith("WAITING");
  expect(approvalState(pending, new Date(now.getTime() + 3_600_000))).toStartWith("EXPIRED");
  expect(approvalState({ ...pending, status: "rejected" }, now)).toStartWith("REJECTED");
  expect(approvalState({ ...pending, status: "failed", error: "Spend limit exceeded" }, now)).toContain("FAILED: Spend limit exceeded");
});

test("a swap quote card carries Lune's fee from the wallet's quote", async () => {
  const [tusd, tsol] = await Promise.all([mockWallet.findToken("u", "tUSD"), mockWallet.findToken("u", "SOL")]);
  if (!tusd || !tsol) throw new Error("the mock wallet lost its tokens");
  const quote: SwapQuote = {
    quoteId: "q1",
    sell: { token: tusd, amount: "20000000" },
    buy: { token: tsol, amount: "277500000" },
    minReceived: { token: tsol, amount: "277500000" },
    fee: { token: tusd, amount: "20000" },
    feeBps: 10,
    priceImpactPct: 0.01,
    route: "Jupiter via Orca · mainnet price, devnet tokens",
    simulation: { ok: true, changes: [], warnings: [], error: null },
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  const wallet: WalletProvider = { ...mockWallet, quoteSwap: async () => quote };
  const { result, widgets } = await run(quoteSwapTool, { sell: "tUSD", buy: "SOL", amount: 20 }, wallet);
  const { minReceived: _same, ...shown } = quote;
  expect(widgets).toEqual([{ type: "swap_quote", ...shown }]);
  expect(result.content).toContain("0.02 tUSD (0.1%)");
});
