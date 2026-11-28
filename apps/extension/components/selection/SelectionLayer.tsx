import type { LookalikeCheck } from '@lune/core/contracts';
import { AnimatePresence, LayoutGroup, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect } from 'react';
import { useSelectionAnchor } from '@/hooks/useSelectionAnchor';
import type { CloseReason } from './CardShell';
import { NotAddressCard } from './NotAddressCard';
import { nameContextOf, type PageAddress } from './pageAddresses';
import { SaveCard } from './SaveCard';
import { SelectionChip } from './SelectionChip';
import { currentPage, useSelectionCard, type PageInfo } from './store';

interface SelectionLayerProps {
  /** The shadow host our UI lives in — selections and presses inside it are ours, not the page's. */
  host: Node | null;
  /** Page the selection belongs to (the playground stands in a sample page). */
  page?: () => PageInfo;
}

/** Puts `range` back as the page selection (typing in the card took it away), so the other Save chips come back. */
function reselect(range: Range | null): void {
  const selection = document.getSelection();
  if (!selection || !range?.startContainer.isConnected) return;
  selection.removeAllRanges();
  selection.addRange(range);
}

/** In-page select-to-save: a Save chip next to every address in the selection, each expanding into its save card. */
export function SelectionLayer({ host, page = currentPage }: SelectionLayerProps) {
  const { selection, dismiss, refresh } = useSelectionAnchor(host);
  const card = useSelectionCard((s) => s.card);
  const open = useSelectionCard((s) => s.open);
  const close = useSelectionCard((s) => s.close);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dismiss]);

  const activate = (found: PageAddress, check: LookalikeCheck | null) => {
    if (!selection) return;
    const info = page();
    open({ text: found.address, range: found.range, page: info, fromChip: true, restore: selection.range, check: check ?? undefined, nameContext: nameContextOf(found, info) });
  };

  // While a card is open the page selection is cleared (its highlight must not paint through the card). Layout effect:
  // it must run before the card's focus effect, or it would take the input's caret with it.
  useLayoutEffect(() => {
    if (card) document.getSelection()?.removeAllRanges();
  }, [card]);

  // Closed from inside (Cancel, X, Escape, done): the selection comes back with its chips. A press in the page = moved on.
  const closeCard = useCallback(
    (reason?: CloseReason) => {
      const restore = useSelectionCard.getState().card?.restore;
      close();
      if (reason === 'outside' || !restore) return;
      reselect(restore);
      refresh();
    },
    [close, refresh],
  );

  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup>
        <AnimatePresence>
          {card ? (
            card.address ? (
              <SaveCard key={`card-${card.key}`} request={{ ...card, address: card.address }} host={host} onClose={closeCard} />
            ) : (
              <NotAddressCard key={`card-${card.key}`} request={card} host={host} onClose={closeCard} />
            )
          ) : (
            selection?.addresses.map((found) => (
              <SelectionChip key={`chip-${found.address}`} address={found.address} range={found.range} onActivate={(check) => activate(found, check)} />
            ))
          )}
        </AnimatePresence>
      </LayoutGroup>
    </MotionConfig>
  );
}
