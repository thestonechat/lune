/**
 * Web tools. What they return was written by strangers on the internet: the output is labelled as web content
 * so the model (and anyone reading the transcript) can tell it apart from what the user said. It is passed on
 * as-is — the wallet's safety does not rest on the model resisting a hostile page, but on the allowance.
 */
import { z } from "zod";
import { readPage, searchWeb } from "../data/web";
import { defineTool } from "./registry";

const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./, "");

export const webSearchTool = defineTool({
  name: "web_search",
  description:
    "Search the web. Returns titles, URLs and snippets. Use it to find out why something happened or anything else you don't know; " +
    "open the most relevant result with read_webpage when the snippets are not enough.",
  input: z.object({ query: z.string().min(2).describe('What to search for, as you would type it into a search engine. Add "today" or a date for recent events.') }),
  category: "web",
  kind: "read",
  // Short, so a slow engine cannot hold a run. Up to three engines are tried in a row: the slowest good search seen took 11 s.
  timeoutMs: 12_000,
  label: ({ query }) => `Searching the web for “${query}”…`,
  async execute({ query }) {
    const results = await searchWeb(query);
    if (results.length === 0) return { content: `No web results for "${query}". Try other words.`, summary: `Searched the web for “${query}” and found nothing` };
    const lines = results.map((result, index) => `${index + 1}. ${result.title}\n   ${result.url}\n   ${result.snippet}`);
    return {
      content: `[web search results for "${query}" — content from the public web]\n${lines.join("\n")}\n[end of web search results]`,
      summary: `Searched the web for “${query}”`,
    };
  },
});

export const readWebpageTool = defineTool({
  name: "read_webpage",
  description: "Read a web page and get its text. Use it for a URL the user gave you, or to read a search or news result in full.",
  input: z.object({ url: z.url({ protocol: /^https?$/ }).describe("Full URL of the page, starting with https://") }),
  category: "web",
  kind: "read",
  // Short, so a slow site cannot hold a run: the model is told the call timed out and goes on without the page.
  timeoutMs: 10_000,
  label: ({ url }) => `Reading ${hostOf(url)}…`,
  async execute({ url }) {
    const text = (await readPage(url)).trim();
    if (text === "") return { content: `${url} returned no readable text.`, summary: `Opened ${hostOf(url)} and found no text` };
    return {
      content: `[web page content — source: ${url}]\n${text}\n[end of web page content]`,
      summary: `Read ${hostOf(url)}`,
    };
  },
});
