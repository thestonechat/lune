/**
 * The agent's eyes on the internet, keyless, via Jina's reader (r.jina.ai renders a page as clean markdown).
 * Search goes through the reader too: DuckDuckGo lite → DuckDuckGo html → Bing, because each of them sometimes
 * answers a datacenter IP with a bot challenge. Set JINA_API_KEY (free) for a higher reader rate limit.
 */
import { BROWSER_USER_AGENT, fetchText } from "./http";

const TIMEOUT_MS = 30_000;

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

function readerHeaders(): Record<string, string> {
  const apiKey = process.env.JINA_API_KEY;
  return { Accept: "text/plain", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) };
}

function viaReader(url: string): Promise<string> {
  return fetchText(`https://r.jina.ai/${url}`, { timeoutMs: TIMEOUT_MS, headers: readerHeaders() });
}

/** Pages of our own app are fetched directly: the reader cannot see localhost during development. */
function isOwnPage(url: string): boolean {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  return appUrl !== undefined && URL.canParse(appUrl) && new URL(url).origin === new URL(appUrl).origin;
}

/** Plain text of an HTML document: what a reader would see, including image alt text and visually hidden text. */
function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<img\b[^>]*\balt="([^"]*)"[^>]*>/gi, " $1 ")
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

/** The readable content of a web page. Untrusted text: callers label it as web content. */
export async function readPage(url: string): Promise<string> {
  if (!isOwnPage(url)) return viaReader(url);
  return htmlToText(await fetchText(url, { timeoutMs: TIMEOUT_MS, headers: { "User-Agent": BROWSER_USER_AGENT } }));
}

/** Drops bold markers; "**why****is**" (adjacent highlighted words) keeps its word break. */
const stripMarkdown = (text: string): string => text.replace(/\*{4}/g, " ").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();

/** DuckDuckGo wraps result links in a redirect: /l/?uddg=<encoded target>. */
function duckDuckGoTarget(link: string): string {
  const encoded = /[?&]uddg=([^&]+)/.exec(link)?.[1];
  if (!encoded) return link;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return link;
  }
}

/** Bing wraps result links too: /ck/a?...&u=a1<base64url target>. */
function bingTarget(link: string): string {
  const encoded = /[?&]u=a1([A-Za-z0-9_-]+)/.exec(link)?.[1];
  return encoded ? Buffer.from(encoded, "base64url").toString() : link;
}

/** "1.[Title](link)\nSnippet\ndisplay-url" */
function parseDuckDuckGoLite(markdown: string): SearchResult[] {
  return [...markdown.matchAll(/^\d+\.\[(.+?)\]\((\S+?)\)\s*\n([^\n]*)/gm)].map((match) => ({
    title: stripMarkdown(match[1] ?? ""),
    url: duckDuckGoTarget(match[2] ?? ""),
    snippet: stripMarkdown(match[3] ?? ""),
  }));
}

/** "## [Title](link)" blocks; the snippet is the longest link text or line of the block. */
function parseHeadingResults(markdown: string, target: (link: string) => string): SearchResult[] {
  return markdown
    .split(/^(?:\d+\.\s+)?## /m)
    .slice(1)
    .flatMap((block) => {
      const heading = /^\[(.+?)\]\((\S+?)\)/.exec(block);
      if (!heading) return [];
      const body = block.slice(heading[0].length);
      const candidates = [...body.matchAll(/\[([^\]!][^\]]*)\]\(/g)].map((match) => match[1] ?? "").concat(body.split("\n"));
      const snippet = candidates
        .map(stripMarkdown)
        .filter((text) => !text.includes("](") && !/^https?:\/\//.test(text))
        .sort((a, b) => b.length - a.length)[0];
      return [{ title: stripMarkdown(heading[1] ?? ""), url: target(heading[2] ?? ""), snippet: snippet ?? "" }];
    });
}

const ENGINES: { url: (query: string) => string; parse: (markdown: string) => SearchResult[] }[] = [
  { url: (query) => `https://lite.duckduckgo.com/lite/?q=${query}`, parse: parseDuckDuckGoLite },
  { url: (query) => `https://duckduckgo.com/html/?q=${query}`, parse: (markdown) => parseHeadingResults(markdown, duckDuckGoTarget) },
  { url: (query) => `https://www.bing.com/search?q=${query}`, parse: (markdown) => parseHeadingResults(markdown, bingTarget) },
];

/** Top web results for a query. Tries each engine until one returns results. */
export async function searchWeb(query: string, limit = 8): Promise<SearchResult[]> {
  const encoded = encodeURIComponent(query);
  let lastError: unknown = null;
  for (const engine of ENGINES) {
    try {
      const results = engine.parse(await viaReader(engine.url(encoded))).filter((result) => /^https?:\/\//.test(result.url));
      if (results.length > 0) return results.slice(0, limit);
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError !== null) throw lastError;
  return [];
}
