/**
 * send_widget: the model asks for a widget by reference and the server fills in the data, from the same sources
 * its tools use. The model never types a price, a balance or a chart point.
 */
import { z } from "zod";
import { getNews, sourceOf } from "../data/news";
import { getPriceHistory, getTokenInfo, summarize } from "../data/market";
import { percent, usd } from "../format";
import { priceRangeSchema, type Widget, widgetSchema } from "../widgets";
import { tokenInput, tokenLabel, tokenNotes } from "./market";
import { defineTool, type ToolContext } from "./registry";

const WIDGET_HEADLINES = 5;

const requestSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("price_chart"), token: tokenInput, range: priceRangeSchema.default("24h") }),
  z.object({ type: z.literal("token"), token: tokenInput }),
  z.object({ type: z.literal("news"), topic: z.string().min(2).optional() }),
  // Web pages only: a `mailto:` or `javascript:` link has no host, and the source built from it would not read back from the event log.
  z.object({ type: z.literal("sources"), sources: z.array(z.object({ title: z.string().min(1), url: z.url({ protocol: /^https?$/ }) })).min(1).max(6) }),
  z.object({ type: z.literal("portfolio") }),
  z.object({ type: z.literal("allowance") }),
]);
type WidgetRequest = z.infer<typeof requestSchema>;

/** The union above, flattened: models and providers handle one flat object far better than a top-level `oneOf`. */
const parameters = {
  type: "object",
  properties: {
    type: {
      type: "string",
      enum: requestSchema.options.map((option) => option.shape.type.value),
      description:
        "price_chart: price chart of a token (needs token, range). token: token card with price, market cap and safety facts (needs token). " +
        "news: list of headlines (optional topic). sources: links to the pages your answer is based on (needs sources). " +
        "portfolio: the user's holdings. allowance: what the AI may spend on its own.",
    },
    token: { type: "string", description: 'For price_chart and token: ticker ("SOL"), name or mint address.' },
    range: { type: "string", enum: priceRangeSchema.options, description: "For price_chart: how far back. Default 24h." },
    topic: { type: "string", description: 'For news: optional topic, e.g. "Solana".' },
    sources: {
      type: "array",
      description: "For sources: 1–6 pages you actually used. Each url must be one a tool returned in this conversation.",
      items: { type: "object", properties: { title: { type: "string" }, url: { type: "string" } }, required: ["title", "url"] },
    },
  },
  required: ["type"],
};

const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./, "");

/** What the step says while the widget is being made, and once it is in the chat. */
function labels(request: WidgetRequest): [doing: string, done: string] {
  switch (request.type) {
    case "price_chart":
      return [`Drawing the ${tokenLabel(request.token)} chart`, `Drew the ${tokenLabel(request.token)} chart`];
    case "token":
      return [`Looking up ${tokenLabel(request.token)}`, `Looked up ${tokenLabel(request.token)}`];
    case "news":
      return ["Collecting headlines", "Collected headlines"];
    case "sources":
      return ["Attaching sources", "Attached sources"];
    case "portfolio":
      return ["Loading your portfolio", "Loaded your portfolio"];
    case "allowance":
      return ["Loading the AI allowance", "Loaded the AI allowance"];
  }
}
const comparable = (url: string): string => url.replace(/^https?:\/\/(www\.)?/, "").replace(/[/#?]+$/, "");

/** Builds the widget and the line that tells the model what the user now sees. */
async function build(request: WidgetRequest, context: ToolContext): Promise<{ widget: Widget; shown: string }> {
  switch (request.type) {
    case "price_chart": {
      const info = await getTokenInfo(request.token);
      const history = await getPriceHistory(info.token.mint, request.range);
      const summary = summarize(history.points);
      return {
        widget: {
          type: "price_chart",
          token: info.token,
          range: request.range,
          priceUsd: summary.endUsd,
          changePct: summary.changePct,
          highUsd: summary.high.priceUsd,
          lowUsd: summary.low.priceUsd,
          series: history.points,
        },
        shown: `${info.token.symbol} ${request.range} price chart: now ${usd(summary.endUsd)}, ${percent(summary.changePct)} over ${request.range}, high ${usd(summary.high.priceUsd)}, low ${usd(summary.low.priceUsd)}`,
      };
    }
    case "token": {
      const info = await getTokenInfo(request.token);
      const day = info.flows["24h"];
      return {
        widget: {
          type: "token",
          token: info.token,
          priceUsd: info.priceUsd,
          change24hPct: day?.priceChangePct ?? null,
          marketCapUsd: info.marketCapUsd,
          volume24hUsd: day?.buyVolumeUsd != null && day.sellVolumeUsd != null ? day.buyVolumeUsd + day.sellVolumeUsd : null,
          liquidityUsd: info.liquidityUsd,
          holders: info.holders,
          verified: info.verified,
          notes: tokenNotes(info),
        },
        shown: `${info.token.symbol} token card: ${usd(info.priceUsd)}, ${info.verified ? "verified" : "not verified"}`,
      };
    }
    case "news": {
      const items = await getNews(request.topic ?? null, WIDGET_HEADLINES);
      if (items.length === 0) throw new Error(`No recent headlines about "${request.topic}" to show.`);
      return {
        widget: { type: "news", topic: request.topic ?? null, items },
        shown: `news list with ${items.length} headlines: ${items.map((item) => `"${item.title}" (${item.publisher})`).join("; ")}`,
      };
    }
    case "sources": {
      const seen = context.toolOutputs.join("\n");
      const unknown = request.sources.filter((source) => !seen.includes(comparable(source.url)));
      if (unknown.length > 0) {
        throw new Error(
          `These URLs were not returned by any tool in this conversation: ${unknown.map((source) => source.url).join(", ")}. ` +
            "Cite only pages you got from web_search, get_news or read_webpage, with the exact URL.",
        );
      }
      return {
        widget: {
          type: "sources",
          items: request.sources.map((source) => ({ title: source.title, url: source.url, publishedAt: null, ...sourceOf(source.url) })),
        },
        shown: `source links: ${request.sources.map((source) => hostOf(source.url)).join(", ")}`,
      };
    }
    case "portfolio": {
      const { portfolio } = await context.wallet.getOverview(context.userId);
      return { widget: { type: "portfolio", portfolio }, shown: `portfolio card: ${usd(portfolio.totalUsd)} total in ${portfolio.holdings.length} tokens` };
    }
    case "allowance": {
      const allowance = await context.wallet.getAllowance(context.userId);
      if (allowance === null) throw new Error("The owner has not given the AI an allowance yet, so there is nothing to show.");
      return { widget: { type: "allowance", allowance }, shown: "allowance card (what the AI may spend on its own)" };
    }
  }
}

export const sendWidgetTool = defineTool({
  name: "send_widget",
  description:
    "Show a widget in the chat. You choose the type and what it is about; the app fills in the live data. " +
    "Use it for charts, token facts, headlines, your sources, the portfolio and the allowance instead of listing numbers in text.",
  input: requestSchema,
  parameters,
  category: "widget",
  kind: "read",
  label: (request) => `${labels(request)[0]}…`,
  async execute(request, context) {
    const { widget, shown } = await build(request, context);
    // What goes into the chat has to read back from the event log: one event that does not would keep the conversation from opening.
    const readable = widgetSchema.safeParse(widget);
    if (!readable.success) throw new Error("The data for this widget is not valid, so it was not shown. Go on without it.");
    context.show(readable.data);
    return { content: `The user now sees this widget — ${shown}. Don't repeat its contents in text.`, summary: labels(request)[1] };
  },
});
