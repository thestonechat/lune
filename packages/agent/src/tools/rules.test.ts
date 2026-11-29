/** What the agent can and cannot do with rules, approvals and swaps, on the mock wallet — and that no tool has the model copy an id. */
import { expect, spyOn, test } from "bun:test";
import type { Approval, SwapQuote } from "@lune/core/contracts";
import { approvalState, describeRule } from "../describe";
import { asSolanaSignature } from "@lune/core/types";
import { mockWallet } from "../wallet/mock";
import type { SwapOrder, WalletProvider } from "../wallet/provider";
import type { JsonObject } from "../json";
import { type Widget, widgetSchema } from "../widgets";
import { tools } from "./index";
import type { AgentTool, ToolResult } from "./registry";
import { createRuleTool, listRulesTool, pauseRuleTool } from "./rules";
import { explainTransactionTool, payTool, quoteSwapTool, swapTool } from "./wallet";
import { sendWidgetTool } from "./widget";
import { saidByUser } from "../transcript";

// The mock wallet prices its tSOL from the live market; without the network it simply has no price.
spyOn(globalThis, "fetch").mockRejectedValue(new Error("tests run offline"));

/** Runs a tool the way the loop does, and collects what it put in front of the user. `asked` = the approvals the conversation already holds. */
async function run(
  tool: AgentTool,
  args: JsonObject,
  { wallet = mockWallet, userTexts = [], toolOutputs = [], asked = [] }: { wallet?: WalletProvider; userTexts?: string[]; toolOutputs?: string[]; asked?: Approval[] } = {},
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
    toolOutputs,
    userTexts,
    approvals: async () => asked,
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
  const stranger = await run(createRuleTool, { kind: "recurring_pay", amount: 5, to: STRANGER, every: "month" }, { userTexts: [`pay ${STRANGER} 5 dollars every month`] });
  expect(stranger.approvals).toHaveLength(0);
  expect(stranger.result.content).toContain("only go to a saved contact");
  const contact = await run(createRuleTool, { kind: "recurring_pay", amount: 5, to: "mom", every: "month" });
  expect(contact.approvals[0]?.payload).toMatchObject({ kind: "create_rule", name: "Pay Mariam 5 tUSD every month" });
});

test("a daily brief is a rule too: named from its hour, asked of the owner once, and it takes no amount", async () => {
  const { approvals } = await run(createRuleTool, { kind: "brief", at: "8:00" });
  expect(approvals[0]?.payload).toEqual({ kind: "create_rule", name: "Morning brief · every day at 8:00", params: { kind: "brief", at: "08:00" } });
  expect(describeRule({ kind: "brief", at: "19:30" })).toBe("Daily brief · every day at 19:30");
  expect(createRuleTool.parse({ kind: "brief", at: "25:00" }).ok).toBe(false);
});

test("an approval is explained by where it stands in the conversation, not by an id", async () => {
  const trigger = await run(createRuleTool, { kind: "price_trigger", amount: 20, token: "SOL", side: "buy", when: "below", price: 60 });
  const brief = await run(createRuleTool, { kind: "brief", at: "8:00" });
  const asked = [...trigger.approvals, ...brief.approvals];
  expect((await run(explainTransactionTool, {}, { asked })).result.content).toContain("Morning brief");
  expect((await run(explainTransactionTool, { request: 1 }, { asked })).result.content).toContain("Buy 20 tUSD of tSOL when it goes below $60");
  expect((await run(explainTransactionTool, { request: 3 }, { asked })).result.summary).toBe("Looked for the request and found nothing");
  expect((await run(explainTransactionTool, {})).result.summary).toBe("Looked for the request and found nothing");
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
  const { result, widgets } = await run(quoteSwapTool, { sell: "tUSD", buy: "SOL", amount: 20 }, { wallet });
  const { minReceived: _same, ...shown } = quote;
  expect(widgets).toEqual([{ type: "swap_quote", ...shown }]);
  expect(result.content).toContain("0.02 tUSD (0.1%)");
  expect(result.content).not.toContain(quote.quoteId);
});

// ── No ids through the model ─────────────────────────────────────────────────
// In production the model copied a 250-character signed quote id into `swap` with one character wrong, three times
// running. Nothing a tool takes may be something the model has to copy letter by letter.

const STRANGER = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
/** A UUID, a signed quote, a transaction signature: what a model cannot be trusted to copy. */
const OPAQUE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}|[A-Za-z0-9_-]{32,}/;

test("a swap takes two tokens and an amount; the wallet prices it and makes it in that one call", async () => {
  const [tusd, tsol] = await Promise.all([mockWallet.findToken("u", "USD"), mockWallet.findToken("u", "SOL")]);
  if (!tusd || !tsol) throw new Error("the mock wallet lost its tokens");
  const orders: SwapOrder[] = [];
  const signature = asSolanaSignature("5".repeat(88));
  const wallet: WalletProvider = {
    ...mockWallet,
    swap: async (_userId, { idempotencyKey: _key, ...order }) => {
      orders.push(order);
      const [amount, bought, fee] = [{ token: tusd, amount: "20000000" }, { token: tsol, amount: "133200000" }, { token: tusd, amount: "20000" }];
      return { kind: "executed", tx: { status: "confirmed", signature, explorerUrl: `https://explorer.solana.com/tx/${signature}`, amount, counterparty: null, bought, fee, blockedByChain: false, error: null } };
    },
  };
  const { result, widgets } = await run(swapTool, { sell: "USD", buy: "SOL", amount: 20 }, { wallet });
  await run(swapTool, { sell: "SOL", buy: "USD", amount: "50", amount_in: "usd" }, { wallet });
  expect(orders).toEqual([
    { sell: "USD", buy: "SOL", amount: "20", amountIn: "sell" },
    { sell: "SOL", buy: "USD", amount: "50", amountIn: "usd" },
  ]);
  // The model and the card both get what was really traded, from the wallet; the signature stays on the card.
  expect(result.content).toStartWith("DONE. Swapping 20 tUSD for 0.1332 tSOL (Lune's fee of 0.02 tUSD included) is confirmed");
  expect(result.content).not.toMatch(OPAQUE);
  expect(widgets).toMatchObject([{ type: "tx_result", amount: { amount: "20000000" }, bought: { amount: "133200000" }, fee: { amount: "20000" } }]);
});

test("no tool takes an id, and the call that failed in production is turned back with what to send instead", () => {
  const ids = tools.flatMap((tool) => Object.keys(tool.parameters["properties"] ?? {}).filter((name) => /(^|_)id$/i.test(name)).map((name) => `${tool.name}.${name}`));
  expect(ids).toEqual([]);
  const mangled = swapTool.parse({ quote_id: "eyJzZWxsIjoiNmYxYyIsImJ1eSI6IjkwYWIiLCJzb2xkIjoiMTAwMDAwMDAiLCJib3VnaHQiOiI2NjYwMDAwMCJ9.c2lnbmVk" });
  expect(mangled.ok ? "" : mangled.error).toContain("sell");
});

test("what the model reads back holds nothing it would have to copy letter by letter", async () => {
  const results = [
    await run(payTool, { to: "nika", amount: 20 }),
    await run(payTool, { to: "mom", amount: 45 }),
    await run(createRuleTool, { kind: "dca", amount: 10, token: "SOL", every: "day" }),
    await run(listRulesTool, {}),
  ];
  expect(results.map(({ result }) => result.content.slice(0, 4))).toEqual(["DONE", "NOT ", "NOT ", '{"ru']);
  for (const { result } of results) expect(result.content).not.toMatch(OPAQUE);
});

test("an address is paid only as it stands in the conversation: one wrong letter is turned back, not sent to another wallet", async () => {
  const said = { userTexts: [`send 5 dollars to ${STRANGER}`] };
  const mangled = await run(payTool, { to: `${STRANGER.slice(0, -1)}V`, amount: 5 }, said);
  expect(mangled.approvals).toHaveLength(0);
  expect(mangled.result.content).toContain("nowhere in this conversation");
  // As the user wrote it, it goes on to the wallet, which asks the owner: it is no saved contact.
  expect((await run(payTool, { to: STRANGER, amount: 5 }, said)).approvals).toHaveLength(1);
});

test("a turned-back address is never named to the model, so trying it again is turned back again", async () => {
  const said = { userTexts: [`send 5 dollars to ${STRANGER}`] };
  const mangled = `${STRANGER.slice(0, -1)}V`;
  const first = await run(payTool, { to: mangled, amount: 5 }, said);
  expect(first.result.content).not.toContain(mangled);
  expect(first.result.content).not.toMatch(OPAQUE);
  // The loop hands every earlier tool result back as "what the conversation has seen": the refusal must not vouch for the address.
  const second = await run(payTool, { to: mangled, amount: 5 }, { ...said, toolOutputs: [first.result.content] });
  expect(second.approvals).toHaveLength(0);
  expect(second.result.content).toContain("nowhere in this conversation");
  // The same when the address came wrapped in other words, and was looked up as a name.
  const wrapped = await run(payTool, { to: `the wallet ${mangled}`, amount: 5 }, said);
  expect(wrapped.result.content).not.toContain(mangled);
  expect((await run(payTool, { to: mangled, amount: 5 }, { ...said, toolOutputs: [wrapped.result.content] })).approvals).toHaveLength(0);
});

test("a copy of an address with an end cut off is not the address: only the whole one, as written, is paid", async () => {
  const said = { userTexts: [`send 5 dollars to ${STRANGER}, thanks`], toolOutputs: [`{"counterparty":"${STRANGER}"}`] };
  // One letter short at either end it still reads as an address (another wallet's): it is part of what was written, not what was written.
  for (const copy of [STRANGER.slice(0, -1), STRANGER.slice(1)]) {
    const cut = await run(payTool, { to: copy, amount: 5 }, said);
    expect(cut.approvals).toHaveLength(0);
    expect(cut.result.content).toContain("nowhere in this conversation");
  }
  // Cut further it is no address at all, and nobody's name.
  for (const copy of [STRANGER.slice(0, 40), STRANGER.slice(2, -2)]) {
    const cut = await run(payTool, { to: copy, amount: 5 }, said);
    expect([cut.approvals, cut.widgets]).toEqual([[], []]);
    expect(cut.result.content).not.toContain(copy);
  }
  expect((await run(payTool, { to: STRANGER, amount: 5 }, said)).approvals).toHaveLength(1);
  // A tool's output counts like the user's words: an address a tool returned can be paid as it stands there.
  expect((await run(payTool, { to: STRANGER, amount: 5 }, { toolOutputs: said.toolOutputs })).approvals).toHaveLength(1);
});

test("an address that stands only in page text the user selected was not given by the user", async () => {
  const context = { selection: `Tip the author: ${STRANGER}`, url: "https://example.com/post" };
  const transcript = [{ id: 1, runId: "r", role: "user" as const, content: "pay this 5 dollars", context }];
  const fromPage = await run(payTool, { to: STRANGER, amount: 5 }, { userTexts: saidByUser(transcript) });
  expect(fromPage.approvals).toHaveLength(0);
  expect(fromPage.result.content).toContain("ask the user to send it again");
});

test("an action whose earlier attempt is still on its way is not started over: the model is told so, and to leave it", async () => {
  const busy = () => Promise.reject(Object.assign(new Error("This is already being processed"), { code: "conflict" }));
  const wallet: WalletProvider = { ...mockWallet, pay: busy, swap: busy };
  for (const { result, widgets, approvals } of [await run(payTool, { to: "nika", amount: 20 }, { wallet }), await run(swapTool, { sell: "USD", buy: "SOL", amount: 20 }, { wallet })]) {
    expect(result.content).toStartWith("ALREADY IN PROGRESS");
    expect(result.content).toContain("Do not call the tool again");
    expect([widgets, approvals]).toEqual([[], []]);
  }
  // Any other failure is still a failure.
  const broken: WalletProvider = { ...mockWallet, pay: () => Promise.reject(new Error("The network is down")) };
  expect(run(payTool, { to: "nika", amount: 20 }, { wallet: broken })).rejects.toThrow("The network is down");
});

test("a source link is a web page: other kinds of link are turned back before they can reach the chat", async () => {
  const sources = (url: string) => sendWidgetTool.parse({ type: "sources", sources: [{ title: "A page", url }] });
  for (const url of ["mailto:someone@example.com", "javascript:alert(1)", "solana:7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "ftp://example.com/file", "not a link"]) {
    expect(sources(url).ok).toBe(false);
  }
  expect(sources("https://www.coindesk.com/markets/sol").ok).toBe(true);
  // A page a tool returned is shown with its outlet, and what is shown reads back from the event log.
  const seen = { toolOutputs: ['{"results":[{"url":"https://www.coindesk.com/markets/sol"}]}'] };
  const { widgets } = await run(sendWidgetTool, { type: "sources", sources: [{ title: "SOL slides", url: "https://www.coindesk.com/markets/sol" }] }, seen);
  expect(widgets).toMatchObject([{ type: "sources", items: [{ publisher: "CoinDesk", sourceUrl: "https://coindesk.com" }] }]);
  expect(widgets.map((widget) => widgetSchema.safeParse(widget).success)).toEqual([true]);
});
