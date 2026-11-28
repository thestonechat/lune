import type { OnchainState } from '@lune/core/contracts';

/** Short status for addresses that aren't simply payable. Active = no text: saved contacts are payable by default. */
export const ALLOWLIST_STATUS: Partial<Record<OnchainState, string>> = {
  pending_add: 'Saving…',
  pending_remove: 'Removing…',
  failed: 'Not saved',
  removed: 'Removed',
};

/** In-flight states win over "active" so a row shows that a change is still being saved. */
const PRIORITY: OnchainState[] = ['pending_remove', 'pending_add', 'failed', 'active', 'removed'];

/** The state that best describes a contact with several addresses. */
export function contactState(states: OnchainState[]): OnchainState | null {
  const set = new Set(states);
  return PRIORITY.find((s) => set.has(s)) ?? null;
}
