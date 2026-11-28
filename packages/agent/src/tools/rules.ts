/**
 * Automation rules: buy on a schedule, act on a price, pay someone regularly, write a daily brief. The agent can ask for a rule, list
 * rules and pause one. It can never start one: a new rule is an approval the owner confirms once, and only then
 * does the AI key run it, inside the allowance. The rule's name is written here from its exact terms.
 */
import { type Money, parseUnits, type Rule, type RuleParams } from "@lune/core/contracts";
import { z } from "zod";
import { describeRule, INTERVAL_SECONDS } from "../describe";
import { tokenLabel } from "./market";
import { defineTool, json, type ToolContext, type ToolResult } from "./registry";
import { amountSchema, resolveRecipient } from "./wallet";

const every = z.enum(["minute", "hour", "day", "week", "month"]);
const schedule = { every, every_count: z.number().int().min(1).max(365).default(1) };
const token = z.string().min(1);

const requestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("dca"), amount: amountSchema, token, ...schedule }),
  z.object({ kind: z.literal("price_trigger"), amount: amountSchema, token, side: z.enum(["buy", "sell"]), when: z.enum(["above", "below"]), price: z.number().positive() }),
  z.object({ kind: z.literal("recurring_pay"), amount: amountSchema, to: z.string().min(1), memo: z.string().max(120).optional(), ...schedule }),
  z.object({ kind: z.literal("brief"), at: z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/) }),
]);
type RuleRequest = z.infer<typeof requestSchema>;

/** The union above, flattened: models and providers handle one flat object far better than a top-level `oneOf`. */
const parameters = {
  type: "object",
  properties: {
    kind: {
      type: "string",
      enum: requestSchema.options.map((option) => option.shape.kind.value),
      description:
        "dca: buy a token on a schedule (needs amount, token, every). price_trigger: buy or sell once a price is crossed (needs amount, token, side, when, price). " +
        "recurring_pay: pay a saved contact on a schedule (needs amount, to, every). " +
        "brief: write a brief of the wallet and the market into this chat every day (needs at).",
    },
    amount: { type: "number", description: "For dca, price_trigger and recurring_pay: dollars each time the rule runs, i.e. how much to spend, sell or pay, e.g. 10." },
    token: { type: "string", description: 'For dca and price_trigger: the token to buy or sell, by symbol, e.g. "SOL".' },
    every: { type: "string", enum: every.options, description: "For dca and recurring_pay: how often it runs." },
    every_count: { type: "integer", description: "Optional, with every: 2 and week = every two weeks. Default 1." },
    side: { type: "string", enum: ["buy", "sell"], description: "For price_trigger: what to do when the price is reached." },
    when: { type: "string", enum: ["above", "below"], description: "For price_trigger: act when the price goes above or below `price`." },
    price: { type: "number", description: "For price_trigger: the price in USD." },
    to: { type: "string", description: 'For recurring_pay: a saved contact\'s name ("Nika", "mom").' },
    memo: { type: "string", description: "For recurring_pay: optional short note." },
    at: { type: "string", description: 'For brief: the time of day on the user\'s clock, 24-hour "HH:MM": "08:00" for 8 in the morning.' },
  },
  required: ["kind"],
};

/** The rule in the contract's exact terms, or the tool's result when something the user said does not resolve. */
async function toParams(request: RuleRequest, context: ToolContext): Promise<RuleParams | ToolResult> {
  if (request.kind === "brief") return { kind: "brief", at: request.at.padStart(5, "0") };
  const { balance } = await context.wallet.getOverview(context.userId);
  const dollars: Money = { token: balance.token, amount: parseUnits(request.amount, balance.token.decimals).toString() };
  if (request.kind === "recurring_pay") {
    const to = await resolveRecipient(request.to, context, "didn't set up the rule");
    if ("content" in to) return to;
    if (to.contactId === null) {
      return {
        content: "A recurring payment can only go to a saved contact, and only the owner can save one, in the app. Tell the user.",
        summary: "Checked contacts and found no matches",
        detail: "This address isn't in your contacts, so Lune didn't set up the rule. Regular payments only go to saved contacts.",
      };
    }
    return { kind: "recurring_pay", to, amount: dollars, everySeconds: request.every_count * INTERVAL_SECONDS[request.every], memo: request.memo ?? null };
  }
  const traded = await context.wallet.findToken(context.userId, request.token);
  if (!traded) {
    return {
      content: `The wallet does not know a token called "${request.token}". Ask the user which token they mean.`,
      summary: `Looked for ${tokenLabel(request.token)} and found no such token`,
      detail: `Your wallet doesn't hold or trade a token called ${tokenLabel(request.token)}, so Lune didn't set up the rule.`,
    };
  }
  if (traded.mint === balance.token.mint) {
    return {
      content: `${traded.symbol} is the wallet's dollar token: a rule trades it for another token. Ask the user which one.`,
      summary: "Checked the rule and found nothing to trade",
      detail: `${traded.symbol} is what the rule pays with, so there is nothing to trade it for. Lune didn't set up the rule.`,
    };
  }
  if (request.kind === "dca") return { kind: "dca", spend: dollars, buy: traded, everySeconds: request.every_count * INTERVAL_SECONDS[request.every] };
  return { kind: "price_trigger", token: traded, when: request.when, priceUsd: request.price, side: request.side, spend: dollars };
}

export const createRuleTool = defineTool({
  name: "create_rule",
  description:
    "Set up an automation rule: buy a token on a schedule (DCA), buy or sell when a price is reached, pay a saved contact regularly, or write a daily brief into the chat. " +
    "It never starts by itself: the user gets an approval card and confirms once; after that the AI runs the rule inside its allowance. " +
    "Call it only when the user asked for this rule, with the amounts and timing they gave.",
  input: requestSchema,
  parameters,
  category: "wallet",
  kind: "act",
  label: () => "Setting up the rule…",
  async execute(request, context) {
    const params = await toParams(request, context);
    if ("content" in params) return params;
    const name = describeRule(params);
    const limits = params.kind === "brief" ? "" : ", inside the allowance";
    const approval = await context.wallet.requestRule(context.userId, { name, params, idempotencyKey: context.toolCallId });
    context.requestApproval(approval);
    return {
      content:
        `NOT ACTIVE YET. The rule "${name}" needs the owner's approval once. The user now sees an approval card and can confirm it with Face ID. ` +
        `Once approved, the AI runs it on its own${limits}. Tell them briefly; do not call the tool again for this.`,
      summary: "Asked for your approval",
      detail: `A new rule needs your OK once. After that Lune runs it on its own${limits}.`,
    };
  },
});

/** A rule as the model reads it. It goes by its name: there is no id for the model to copy back. */
const forModel = (rule: Rule) => ({
  name: rule.name,
  does: describeRule(rule.params),
  status: rule.status,
  nextRunAt: rule.nextRunAt,
  lastRunAt: rule.lastRunAt,
  timesRun: rule.runCount,
});

const RULE_CARDS = 6;

export const listRulesTool = defineTool({
  name: "list_rules",
  description: "The user's automation rules: what each does, whether it is active or paused, when it last ran and runs next. Shows them as cards.",
  input: z.object({}),
  category: "wallet",
  kind: "read",
  label: () => "Looking at your rules…",
  async execute(_input, context) {
    const rules = await context.wallet.listRules(context.userId);
    for (const rule of rules.slice(0, RULE_CARDS)) context.show({ type: "rule", rule });
    return {
      content: json({ rules: rules.map(forModel), note: rules.length > 0 ? "The user sees these rules as cards." : "The user has no rules yet." }),
      summary: rules.length > 0 ? "Looked at your rules" : "Looked at your rules and found none",
    };
  },
});

export const pauseRuleTool = defineTool({
  name: "pause_rule",
  description: "Pause an active rule so it stops running. Resuming is the user's to do, in the app.",
  input: z.object({ rule: z.string().min(1).describe("The rule's name from list_rules, or enough of it to tell it apart.") }),
  category: "wallet",
  kind: "act",
  label: () => "Pausing the rule…",
  async execute({ rule: wanted }, context) {
    const rules = await context.wallet.listRules(context.userId);
    const text = wanted.trim().toLowerCase();
    const named = rules.filter((rule) => rule.name.toLowerCase().includes(text));
    // The full name wins over a part of it, and a rule that can be paused over one that cannot.
    const exact = named.filter((rule) => rule.name.toLowerCase() === text);
    const fitting = exact.length > 0 ? exact : named;
    const active = fitting.filter((rule) => rule.status === "active");
    const matches = active.length > 0 ? active : fitting;
    const [match] = matches;
    if (!match || matches.length > 1) {
      const problem = match ? `"${wanted}" fits several rules` : `No rule matches "${wanted}"`;
      return {
        content: `${problem}. ${json({ rules: rules.map(forModel) })} Use a rule's name, or ask the user which one.`,
        summary: match ? "Looked at your rules and found more than one match" : "Looked at your rules and found no match",
      };
    }
    if (match.status !== "active") {
      const status = match.status.replace("_", " ");
      return { content: `"${match.name}" is ${status}, not active: there is nothing to pause.`, summary: "Looked at the rule and left it as it is", detail: `“${match.name}” is ${status}, so there was nothing to pause.` };
    }
    const paused = await context.wallet.pauseRule(context.userId, match.id);
    context.show({ type: "rule", rule: paused });
    return {
      content: `DONE. "${paused.name}" is paused and will not run. The user sees the rule; they can resume it in the app.`,
      summary: "Paused a rule",
      detail: `“${paused.name}” won't run until you resume it in the app.`,
    };
  },
});
