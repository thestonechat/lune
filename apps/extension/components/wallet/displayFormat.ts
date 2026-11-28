/** Display-only helpers for wallet screens (candidates for lib/format.ts). */

const dateTime = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const weekdayDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const clockTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** "Nov 27, 2:14 PM" — the exact moment, next to the relative one. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

/** "12:00 AM" — e.g. when the agent's daily limit resets. */
export function formatClockTime(iso: string): string {
  return clockTime.format(new Date(iso));
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Feed section label: "Today", "Yesterday", "Mon, Nov 24". */
export function dayLabel(iso: string, now = new Date()): string {
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return weekdayDate.format(new Date(iso));
}

/** Groups items (already newest first) into consecutive day sections. */
export function groupByDay<T extends { at: string }>(items: readonly T[]): { label: string; items: T[] }[] {
  const groups: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const label = dayLabel(item.at);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

/** "app.slack.com" from a saved-from URL; falls back to the raw text. */
export function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
