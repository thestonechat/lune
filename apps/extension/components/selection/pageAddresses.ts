import { ADDRESS_MARK, OTHER_ADDRESS_MARK, type SuggestNameRequest } from '@lune/core/contracts';
import type { SolanaAddress } from '@lune/core/types';
import { findAddresses } from '@/lib/address';
import type { PageInfo } from './store';

/** A Solana address found in the page, with its own range (a Save button sits next to it). */
export interface PageAddress {
  address: SolanaAddress;
  range: Range;
}

/** Chips for at most this many addresses in one selection (the first ones, in page order). */
const MAX_ADDRESSES = 8;
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA']);

/**
 * Each distinct, visible address wholly inside `range` (in page order). Matched against the whole text node, so a
 * partly selected address never turns into a shorter "valid" one. Addresses split across elements are not found.
 */
export function addressesIn(range: Range): PageAddress[] {
  const root = range.commonAncestorContainer;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: PageAddress[] = [];
  for (let node = root instanceof Text ? root : walker.nextNode(); node instanceof Text && found.length < MAX_ADDRESSES; node = walker.nextNode()) {
    if (!range.intersectsNode(node) || SKIPPED.has(node.parentElement?.tagName ?? '')) continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    for (const { address, index } of findAddresses(node.data)) {
      if (index < start || index + address.length > end || found.some((f) => f.address === address)) continue;
      const own = document.createRange();
      own.setStart(node, index);
      own.setEnd(node, index + address.length);
      // Hidden text (collapsed menus, off-screen templates) has no boxes to anchor to.
      if (own.getClientRects().length) found.push({ address, range: own });
    }
  }
  return found.slice(0, MAX_ADDRESSES);
}

// ── Name context: the page text the name suggestion reads ─────────────────────

/** Grow the block until it says something besides the address (a bare WhatsApp bubble, a table cell). */
const MIN_CONTEXT = 40;
/** Names usually come before the address (author, "Tulum: …"), so the window leans back. */
const BEFORE = 800;
const AFTER = 300;
/** Where chat and social apps put whoever wrote the message. */
const AUTHOR = [
  '[data-qa="message_sender_name"]',
  '[itemprop="author"]',
  '[rel="author"]',
  '[class*="author" i]',
  '[class*="sender" i]',
  '[class*="username" i]',
  '[class*="name" i]',
].join(',');
const AUTHOR_DEPTH = 6;
/**
 * Nothing this long made of letters and digits is a name: addresses of any chain, private keys, signatures, hashes,
 * tokens (base58, hex, base62). None of it leaves the browser.
 */
const OPAQUE_RUN = /[0-9A-Za-z]{24,}/g;

/** Rendered text (line breaks between blocks); only for the one block that is sent. */
const textOf = (element: Element) => (element instanceof HTMLElement ? element.innerText : (element.textContent ?? ''));
/** Cheap length/label reads while searching (no layout). */
const rawText = (element: Element) => element.textContent ?? '';
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const tidy = (text: string) => text.replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n');

function blockAround(element: Element, address: string): Element {
  let block = element;
  while (block.parentElement && block.parentElement !== document.body && rawText(block).trim().length - address.length < MIN_CONTEXT) block = block.parentElement;
  return block;
}

/** The nearest author name the page shows before the address, if it marks one. */
function authorBefore(start: Node, from: Element): string | null {
  // WhatsApp Web: `data-pre-plain-text="[19:43, 11/28/2026] Ana: "` on the message.
  const plain = from.closest('[data-pre-plain-text]')?.getAttribute('data-pre-plain-text');
  const fromPlain = plain && /\]\s*(.+?):\s*$/.exec(plain)?.[1];
  if (fromPlain) return oneLine(fromPlain).slice(0, 80);
  let scope: Element | null = from;
  for (let depth = 0; scope && depth < AUTHOR_DEPTH; scope = scope.parentElement, depth++) {
    const names = [...scope.querySelectorAll(AUTHOR)]
      .filter((el) => !el.contains(start) && el.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING)
      .map((el) => oneLine(rawText(el)))
      .filter((name) => name.length > 0 && name.length <= 64 && !findAddresses(name).length);
    const nearest = names.at(-1);
    if (nearest) return nearest;
  }
  return null;
}

/**
 * The text around one address for the name suggestion: its message / row / paragraph (window capped near 1 KB), the
 * nearest author and the page title. The address itself becomes ADDRESS_MARK and every other address or key-like run
 * (OPAQUE_RUN) OTHER_ADDRESS_MARK, so no address, key or signature ever leaves the browser this way.
 */
export function nameContextOf({ address, range }: PageAddress, page: PageInfo): SuggestNameRequest | null {
  const start = range.startContainer;
  const element = start instanceof Element ? start : start.parentElement;
  if (!element?.isConnected) return null;
  // Titles (tweets, explorers) and authors can hold addresses too: everything sent is masked, before any cut.
  const mask = (value: string) => value.replaceAll(address, ADDRESS_MARK).replace(OPAQUE_RUN, OTHER_ADDRESS_MARK);
  const text = mask(tidy(textOf(blockAround(element, address))));
  const at = text.indexOf(ADDRESS_MARK);
  const author = authorBefore(start, element);
  return {
    page: mask(oneLine(page.title)).slice(0, 200),
    author: author && mask(author).slice(0, 80),
    text: at < 0 ? ADDRESS_MARK : text.slice(Math.max(0, at - BEFORE), at + ADDRESS_MARK.length + AFTER).trim(),
  };
}
