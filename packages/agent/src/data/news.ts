/**
 * Crypto news from keyless RSS/Atom feeds. Tolerant regex parsing, no XML library.
 * Feeds are cached for a few minutes per process; a feed that fails or times out is skipped.
 */
import { clip } from "../json";
import type { NewsItem } from "../widgets";
import { cached } from "./cache";
import { BROWSER_USER_AGENT, fetchText } from "./http";

const FEEDS: { publisher: string; domain: string; url: string }[] = [
  { publisher: "CoinDesk", domain: "coindesk.com", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { publisher: "Cointelegraph", domain: "cointelegraph.com", url: "https://cointelegraph.com/rss" },
  { publisher: "The Block", domain: "theblock.co", url: "https://www.theblock.co/rss.xml" },
  { publisher: "Decrypt", domain: "decrypt.co", url: "https://decrypt.co/feed" },
  { publisher: "Blockworks", domain: "blockworks.com", url: "https://blockworks.co/feed" },
  { publisher: "DL News", domain: "dlnews.com", url: "https://www.dlnews.com/arc/outboundfeeds/rss/" },
  { publisher: "The Defiant", domain: "thedefiant.io", url: "https://thedefiant.io/feed" },
];
/** Cointelegraph publishes a feed per tag; these fill in when the general feeds are thin on a topic. */
const TAG_FEEDS = ["solana", "bitcoin", "ethereum"];
const tagFeed = (tag: string) => ({ publisher: "Cointelegraph", url: `https://cointelegraph.com/rss/tag/${tag}` });

/**
 * Who published a page: the outlet's name for the feeds above, the bare domain for anything else, with the site's
 * home page and its favicon (Google's favicon service: one URL shape that works for every domain).
 */
export function sourceOf(url: string): { publisher: string; sourceUrl: string; sourceIconUrl: string } {
  const host = new URL(url).hostname.replace(/^www\./, "");
  const outlet = FEEDS.find(({ domain }) => host === domain || host.endsWith(`.${domain}`));
  const domain = outlet?.domain ?? host;
  return { publisher: outlet?.publisher ?? host, sourceUrl: `https://${domain}`, sourceIconUrl: `https://www.google.com/s2/favicons?domain=${domain}&sz=64` };
}

const FEED_TIMEOUT_MS = 8_000;
const SUMMARY_LIMIT = 280;
/** Words that say nothing about the topic ("SOL price news today" is about SOL). */
const STOPWORDS = new Set(["price", "prices", "news", "today", "latest", "crypto", "market", "markets", "token", "coin", "the", "and", "for", "why", "what", "about", "did", "move", "moved"]);
/** Ticker ↔ name, so "SOL" finds "Solana" headlines and the other way round. */
const SYNONYMS: string[][] = [
  ["sol", "solana"],
  ["btc", "bitcoin"],
  ["eth", "ethereum", "ether"],
  ["jup", "jupiter"],
];

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    const lower = entity.toLowerCase();
    const code = lower.startsWith("#x") ? Number.parseInt(lower.slice(2), 16) : lower.startsWith("#") ? Number.parseInt(lower.slice(1), 10) : null;
    if (code === null) return ENTITIES[lower] ?? whole;
    return Number.isNaN(code) || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? "" : String.fromCodePoint(code);
  });
}

/** CDATA unwrap → entity decode → HTML strip → second decode (double-escaped feeds) → collapse whitespace. */
function cleanText(raw: string): string {
  return decodeEntities(decodeEntities(raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/[\0-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Inner text of the first unprefixed `<tag>` in the block (so `<media:title>` never shadows `<title>`). */
function tagText(block: string, tag: string): string | null {
  return new RegExp(`<${tag}(?=[\\s>])[^>]*>([\\s\\S]*?)</${tag}>`, "i").exec(block)?.[1] ?? null;
}

/** RSS `<link>url</link>`, or Atom `<link href="…"/>`. */
function itemLink(block: string): string | null {
  const rss = tagText(block, "link");
  if (rss !== null && rss.trim() !== "") return cleanText(rss);
  const href = /<link\b[^>]*\bhref="([^"]*)"/i.exec(block)?.[1];
  return href === undefined ? null : decodeEntities(href);
}

/** The item's lead image: RSS `media:content`, `media:thumbnail` or `enclosure`, or Atom `<link rel="enclosure">`. */
function itemImage(block: string): string | null {
  for (const [tag, name = ""] of block.matchAll(/<(media:content|media:thumbnail|enclosure|link)\b[^>]*>/gi)) {
    if (name.toLowerCase() === "link" && !/\brel="enclosure"/i.test(tag)) continue;
    const type = /\btype="([^"]*)"/i.exec(tag)?.[1];
    if (type !== undefined && !type.startsWith("image/")) continue;
    const url = decodeEntities(/\b(?:url|href)="([^"]*)"/i.exec(tag)?.[1] ?? "");
    if (/^https?:\/\//.test(url) && URL.canParse(url)) return url;
  }
  return null;
}

function parseFeed(xml: string, publisher: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const match of xml.matchAll(/<(item|entry)(?=[\s>])[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const block = match[2] ?? "";
    const title = cleanText(tagText(block, "title") ?? "");
    const url = itemLink(block);
    if (title === "" || url === null || !/^https?:\/\//i.test(url) || !URL.canParse(url)) continue;
    const link = new URL(url);
    for (const param of [...link.searchParams.keys()]) if (param.startsWith("utm_")) link.searchParams.delete(param);
    const published = new Date(cleanText(tagText(block, "pubDate") ?? tagText(block, "published") ?? tagText(block, "updated") ?? ""));
    const summary = cleanText(tagText(block, "description") ?? tagText(block, "summary") ?? "");
    items.push({
      title,
      url: link.toString(),
      publishedAt: Number.isNaN(published.getTime()) ? null : published.toISOString(),
      summary: summary === "" || summary === title ? null : summary.length > SUMMARY_LIMIT ? `${clip(summary, SUMMARY_LIMIT)}…` : summary,
      imageUrl: itemImage(block),
      ...sourceOf(link.toString()),
      publisher,
    });
  }
  return items;
}

const loadFeed = cached(180_000, async (key: string): Promise<NewsItem[]> => {
  const [publisher = "", url = ""] = key.split("|");
  const xml = await fetchText(url, { timeoutMs: FEED_TIMEOUT_MS, headers: { "User-Agent": BROWSER_USER_AGENT } });
  return parseFeed(xml, publisher);
});

function searchTerms(topic: string): string[] {
  const words = topic.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 && !STOPWORDS.has(word));
  return [...new Set(words.flatMap((word) => SYNONYMS.find((group) => group.includes(word)) ?? [word]))];
}

/** How many topic terms the item mentions as whole words. */
function relevance(item: NewsItem, terms: string[]): number {
  const text = `${item.title} ${item.summary ?? ""}`;
  return terms.filter((term) => new RegExp(`(^|[^\\p{L}\\p{N}])${term}([^\\p{L}\\p{N}]|$)`, "iu").test(text)).length;
}

/** Latest crypto headlines, newest first. With a topic: only matching items, headline matches before mentions. */
export async function getNews(topic: string | null, limit: number): Promise<NewsItem[]> {
  const terms = topic === null ? [] : searchTerms(topic);
  const feeds = [...FEEDS, ...TAG_FEEDS.filter((tag) => terms.includes(tag)).map(tagFeed)];
  const loaded = await Promise.all(feeds.map((feed) => loadFeed(`${feed.publisher}|${feed.url}`).catch(() => [])));
  const items = [...new Map(loaded.flat().map((item) => [item.url, item])).values()];
  const newestFirst = (a: NewsItem, b: NewsItem): number => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "");
  if (terms.length === 0) return items.sort(newestFirst).slice(0, limit);
  const inHeadline = (item: NewsItem): number => (relevance({ ...item, summary: null }, terms) > 0 ? 1 : 0);
  return items
    .filter((item) => relevance(item, terms) > 0)
    .sort((a, b) => inHeadline(b) - inHeadline(a) || newestFirst(a, b))
    .slice(0, limit);
}
