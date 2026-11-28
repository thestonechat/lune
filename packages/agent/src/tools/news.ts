import { z } from "zod";
import { getNews } from "../data/news";
import { defineTool, json } from "./registry";

const HEADLINES = 8;

export const getNewsTool = defineTool({
  name: "get_news",
  description:
    "Latest crypto headlines from major outlets (CoinDesk, Cointelegraph, The Block, Decrypt, Blockworks, DL News, The Defiant): " +
    'title, outlet, URL, publication time and a short summary. Give a topic ("Solana", "bitcoin etf") to filter; leave it out for the top stories. ' +
    "For anything these outlets may not cover, use web_search.",
  input: z.object({ topic: z.string().min(2).optional().describe('A token, project or theme, e.g. "Solana". Omit for general crypto news.') }),
  category: "news",
  kind: "read",
  label: ({ topic }) => `Reading ${topic ?? "crypto"} news…`,
  async execute({ topic }) {
    const items = await getNews(topic ?? null, HEADLINES);
    if (items.length === 0) {
      return { content: `No recent headlines about "${topic}" in the news feeds. Try web_search.`, summary: `Looked for ${topic ?? "crypto"} news and found none` };
    }
    // The model gets the words; pictures and outlet icons are for the news widget.
    const headlines = items.map(({ title, publisher, url, publishedAt, summary }) => ({ title, publisher, url, publishedAt, summary }));
    return {
      content: json({ topic: topic ?? null, now: new Date().toISOString(), headlines }),
      summary: `Read ${topic ?? "crypto"} news`,
    };
  },
});
