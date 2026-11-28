import type { SolanaAddress } from '@lune/core/types';
import { create } from 'zustand';
import { parseSolanaAddress } from '@/lib/address';
import { send } from '@/lib/messaging';
import type { SaveStep } from './useSaveFlow';

/** The page the card was opened on — `location` in content scripts, a stand-in in the playground. */
export interface PageInfo {
  url: string;
  title: string;
}

export interface CardRequest {
  /** Bumped per open so the card remounts (fresh state) even for the same text. */
  key: number;
  text: string;
  /** Null when `text` is not a Solana address (context menu on arbitrary text). */
  address: SolanaAddress | null;
  /** Live range the card follows on scroll; null = top-right fallback. */
  range: Range | null;
  page: PageInfo;
  /** Opened from the in-page chip — the card grows out of it instead of popping in. */
  fromChip?: boolean;
  /** Skips the address check and starts in this step (playground screenshots). */
  initialStep?: SaveStep;
}

interface SelectionCardState {
  card: CardRequest | null;
  open: (request: Omit<CardRequest, 'key' | 'address'>) => void;
  close: () => void;
}

let nextKey = 0;

/** Which in-page card is open. Driven by the chip, the context menu, and the playground. */
export const useSelectionCard = create<SelectionCardState>((set) => ({
  card: null,
  open: (request) => set({ card: { ...request, key: ++nextKey, address: parseSolanaAddress(request.text) } }),
  close: () => set({ card: null }),
}));

export const currentPage = (): PageInfo => ({ url: location.href, title: document.title });

/**
 * Hands the text to the side panel. Call straight from a click handler: the background opens the panel inside this
 * user gesture, which browsers require.
 */
export function askLune(text: string, page: PageInfo): void {
  send({ type: 'agent.askAbout', selection: text.slice(0, 4000), url: page.url.slice(0, 2048) || null, title: page.title.slice(0, 512) || null }).catch(() => {
    // Best effort: there is nothing useful to show in the page if the hand-off fails.
  });
}

/** The current page selection as a detached range (it stays valid after the selection collapses). */
export function currentSelectionRange(): Range | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  return selection.getRangeAt(0).cloneRange();
}
