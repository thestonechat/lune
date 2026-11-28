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

/** The API's message context; a page URL the server wouldn't accept (about:blank, file paths …) is left out. */
export function toMessageContext({ selection, url }: SelectionContext): MessageContext {
  const trimmed = selection.trim().slice(0, MAX_SELECTION_LENGTH);
  return messageContextSchema.safeParse({ selection: trimmed, url }).data ?? { selection: trimmed };
}
