/** "Ask Lune about this" selections: staged by the background, sent as the message's `context`, shown as a quote. */
import { MAX_SELECTION_LENGTH, messageContextSchema, type MessageContext } from '@lune/agent/client';

/** Text selected on a web page, handed over by the background (lib/messaging.ts ASK_CONTEXT_KEY). */
export interface SelectionContext {
  selection: string;
  url: string | null;
  title: string | null;
}

export function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max).trimEnd()}…` : flat;
}

/** "nytimes.com" for a page URL, else the page title. */
export function contextSource({ url, title }: { url?: string | null; title?: string | null }): string | null {
  if (url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '') || null;
    } catch {
      // Not a URL (e.g. a PDF viewer) — fall back to the title.
    }
  }
  return title ?? null;
}

/** Where a page is, without what its address may carry: the http(s) origin and path, no query string or fragment (tokens, ids). */
function pageAddress(url: string | null): string | undefined {
  if (!url || !URL.canParse(url)) return undefined;
  const { protocol, origin, pathname } = new URL(url);
  return protocol === 'http:' || protocol === 'https:' ? origin + pathname : undefined;
}

/** The API's message context; of the page only its origin and path go along (nothing for about:blank, file paths …). */
export function toMessageContext({ selection, url }: SelectionContext): MessageContext {
  const trimmed = selection.trim().slice(0, MAX_SELECTION_LENGTH);
  return messageContextSchema.safeParse({ selection: trimmed, url: pageAddress(url) }).data ?? { selection: trimmed };
}
