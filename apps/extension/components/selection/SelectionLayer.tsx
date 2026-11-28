import { AnimatePresence, LayoutGroup, MotionConfig } from 'motion/react';
import { useCallback, useEffect } from 'react';
import { useSelectionAnchor } from '@/hooks/useSelectionAnchor';
import { NotAddressCard } from './NotAddressCard';
import { SaveCard } from './SaveCard';
import { SelectionChip } from './SelectionChip';
import { askLune, currentPage, useSelectionCard, type PageInfo } from './store';

interface SelectionLayerProps {
  /** The shadow host our UI lives in — selections and presses inside it are ours, not the page's. */
  host: Node | null;
  /** Page the selection belongs to (the playground stands in a sample page). */
  page?: () => PageInfo;
}

/** In-page select-to-save: a chip at the end of the selection, expanding into the save card. */
export function SelectionLayer({ host, page = currentPage }: SelectionLayerProps) {
  const { selection, dismiss } = useSelectionAnchor(host);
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

  const activateChip = useCallback(() => {
    if (!selection) return;
    dismiss();
    if (selection.kind === 'address') open({ text: selection.text, range: selection.range, page: page(), fromChip: true });
    else askLune(selection.text, page());
  }, [dismiss, open, page, selection]);

  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup>
        <AnimatePresence>
          {card ? (
            card.address ? (
              <SaveCard key={`card-${card.key}`} request={{ ...card, address: card.address }} host={host} onClose={close} />
            ) : (
              <NotAddressCard
                key={`card-${card.key}`}
                request={card}
                host={host}
                onAsk={() => {
                  askLune(card.text, card.page);
                  close();
                }}
                onClose={close}
              />
            )
          ) : (
            selection && <SelectionChip key={`chip-${selection.kind}-${selection.text}`} kind={selection.kind} range={selection.range} onActivate={activateChip} />
          )}
        </AnimatePresence>
      </LayoutGroup>
    </MotionConfig>
  );
}
