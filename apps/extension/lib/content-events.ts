/** Background → content-script messages (context-menu actions on the current page). */
export const CONTENT_EVENT = 'luneContent';

export type ContentEvent = { type: 'open-save'; text: string };

export function readContentEvent(message: unknown): ContentEvent | null {
  if (typeof message !== 'object' || message === null || !(CONTENT_EVENT in message)) return null;
  const event = (message as Record<string, unknown>)[CONTENT_EVENT] as ContentEvent;
  return event?.type === 'open-save' && typeof event.text === 'string' ? event : null;
}
