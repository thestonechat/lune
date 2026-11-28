/** DEV ONLY — sample pages and forced card states for the select-to-save playground. */
import type { LookalikeCheck } from '@lune/core/contracts';
import type { SolanaAddress } from '@lune/core/types';
import type { PageInfo } from '@/components/selection/store';
import type { SaveStep } from '@/components/selection/useSaveFlow';
import { ADDRESSES } from '@/lib/api/mock/data';

/** Valid base58 key that is in no contact list — the first-time recipient. */
export const NEW_ADDRESS = '5VfMsFxeEPxAg7C79pvVaNjPbNavMRMAMwRmMKdWKKjJ' as SolanaAddress;

export const SLACK: PageInfo = { url: 'https://app.slack.com/client/T04LUNE/C07DESIGN', title: '#design — Slack' };
export const NEWS: PageInfo = { url: 'https://markets.example.com/solana-slides-6-percent', title: 'Solana slides 6% as ETF flows cool' };

/** Selections inherit the page of the sample block they're in (`data-sample-url`), like a real tab would. */
export function samplePage(): PageInfo {
  const node = document.getSelection()?.anchorNode;
  const block = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>('[data-sample-url]');
  return block ? { url: block.dataset.sampleUrl ?? SLACK.url, title: block.dataset.sampleTitle ?? SLACK.title } : SLACK;
}

const newCheck: LookalikeCheck = {
  address: NEW_ADDRESS,
  verdict: 'new',
  matches: [],
  warnings: [{ code: 'first_time_recipient', severity: 'info', message: "You've never paid this address before." }],
};

const NIKA = { id: '00000000-0000-4000-8000-000000000001', name: 'Nika' };

const knownCheck: LookalikeCheck = {
  address: ADDRESSES.nika,
  verdict: 'known',
  matches: [{ address: ADDRESSES.nika, contact: NIKA, sharedPrefix: 44, sharedSuffix: 44 }],
  warnings: [],
};

const lookalikeCheck: LookalikeCheck = {
  address: ADDRESSES.nikaLookalike,
  verdict: 'lookalike',
  matches: [{ address: ADDRESSES.nika, contact: NIKA, sharedPrefix: 4, sharedSuffix: 4 }],
  warnings: [],
};

export interface ForcedState {
  label: string;
  address: SolanaAddress;
  /** Id of the sample element the card anchors to. */
  anchor: string;
  step: SaveStep;
}

export const FORCED_STATES: ForcedState[] = [
  { label: 'Checking', address: NEW_ADDRESS, anchor: 'sample-new', step: { name: 'checking' } },
  { label: 'First-time', address: NEW_ADDRESS, anchor: 'sample-new', step: { name: 'review', check: newCheck } },
  { label: 'Known', address: ADDRESSES.nika, anchor: 'sample-known', step: { name: 'review', check: knownCheck } },
  { label: 'Lookalike', address: ADDRESSES.nikaLookalike, anchor: 'sample-lookalike', step: { name: 'review', check: lookalikeCheck } },
  { label: 'Saving', address: NEW_ADDRESS, anchor: 'sample-new', step: { name: 'saving', check: newCheck, contactName: 'Levan' } },
  // Fake approval id: the frame renders for screenshots; confirming there reports "not found".
  {
    label: 'Confirm',
    address: NEW_ADDRESS,
    anchor: 'sample-new',
    step: { name: 'confirm', check: newCheck, contactName: 'Levan', approvalId: '00000000-0000-4000-8000-00000000c0f1' },
  },
  { label: 'Saved', address: NEW_ADDRESS, anchor: 'sample-new', step: { name: 'saved', contactName: 'Levan' } },
  {
    label: 'Failed',
    address: NEW_ADDRESS,
    anchor: 'sample-new',
    step: { name: 'failed', message: 'Lune background is not responding', check: newCheck },
  },
];

/** A range over a sample element, so forced cards sit where a real selection would. */
export function rangeOf(id: string): Range | null {
  const el = document.getElementById(id);
  if (!el) return null;
  const range = document.createRange();
  range.selectNodeContents(el);
  return range;
}
