import type { ApprovalStatus, LookalikeCheck } from '@lune/core/contracts';
import type { SolanaAddress } from '@lune/core/types';
import { useCallback, useEffect, useState } from 'react';
import { MessageError, send } from '@/lib/messaging';

export type SaveStep =
  | { name: 'checking' }
  | { name: 'review'; check: LookalikeCheck }
  | { name: 'saving'; check: LookalikeCheck; contactName: string }
  /** Waiting for the owner to type their password into the confirm frame. */
  | { name: 'confirm'; check: LookalikeCheck; contactName: string; approvalId: string }
  | { name: 'saved'; contactName: string }
  | { name: 'failed'; message: string; check: LookalikeCheck | null };

const NOT_SET_UP = 'Set up Lune from the toolbar button first, then save this address.';
const LOCKED = 'Unlock Lune from the toolbar, then save this address.';
const POLL_MS = 1000;

const ENDED: Partial<Record<ApprovalStatus, string>> = {
  rejected: 'This save was declined. Nothing was added.',
  expired: 'This request timed out before it was confirmed. Nothing was added.',
  failed: "Lune couldn't finish saving this contact. Nothing was added.",
};

/** Only http(s) pages are worth remembering as a source (the background takes it from Chrome for content scripts). */
function sourceUrlOf(url: string): string | null {
  return /^https?:\/\//.test(url) && URL.canParse(url) ? url : null;
}

/** Locked reads the same wherever it is found out (before asking, or by the background in the middle of a save). */
const messageOf = (error: unknown) =>
  error instanceof MessageError && error.code === 'locked' ? LOCKED : error instanceof Error ? error.message : 'Something went wrong. Try again.';

/** A web page gets nothing from a wallet that is not set up or is locked: say which, before asking for anything. */
async function requireReady(): Promise<void> {
  const status = await send({ type: 'vault.status' });
  if (!status.exists) throw new MessageError(NOT_SET_UP);
  if (!status.unlocked) throw new MessageError(LOCKED);
}

/**
 * Select-to-save state machine: check the address (lookalike / known / new) → create the pending contact save →
 * the owner confirms it with their password in the extension-origin frame. The frame tells the page nothing: the
 * save counts once `contacts.saveStatus` (the background) reports `executed`, which a light poll watches for.
 */
export function useSaveFlow({ address, pageUrl, initialStep }: { address: SolanaAddress; pageUrl: string; initialStep?: SaveStep }) {
  const [step, setStep] = useState<SaveStep>(initialStep ?? { name: 'checking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (initialStep && attempt === 0) return;
    let live = true;
    requireReady()
      .then(() => send({ type: 'contacts.check', address }))
      .then(
        (check) => live && setStep({ name: 'review', check }),
        (error: unknown) => live && setStep({ name: 'failed', message: messageOf(error), check: null }),
      );
    return () => {
      live = false;
    };
  }, [address, attempt, initialStep]);

  const settle = useCallback((approvalId: string, status: ApprovalStatus) => {
    setStep((s) => {
      if (s.name !== 'confirm' || s.approvalId !== approvalId) return s;
      if (status === 'executed') return { name: 'saved', contactName: s.contactName };
      const ended = ENDED[status];
      return ended ? { name: 'failed', message: ended, check: s.check } : s;
    });
  }, []);

  const save = useCallback(
    async (check: LookalikeCheck, contactName: string) => {
      setStep({ name: 'saving', check, contactName });
      try {
        await requireReady();
        const { contact, approval } = await send({ type: 'contacts.save', name: contactName, address, sourceUrl: sourceUrlOf(pageUrl) });
        // Extension pages (the playground) are trusted and sign right away; from a web page it waits for the password.
        if (approval.status === 'executed') return setStep({ name: 'saved', contactName: contact.name });
        setStep({ name: 'confirm', check, contactName: contact.name, approvalId: approval.id });
      } catch (error) {
        setStep({ name: 'failed', message: messageOf(error), check });
      }
    },
    [address, pageUrl],
  );

  const approvalId = step.name === 'confirm' ? step.approvalId : null;

  // While the owner confirms in the frame, ask the background where the save stands.
  useEffect(() => {
    if (!approvalId) return;
    const timer = setInterval(() => {
      send({ type: 'contacts.saveStatus', approvalId }).then(
        ({ status }) => settle(approvalId, status),
        () => {
          // Transient (service worker waking up, auto-locked until the frame unlocks); the next poll tries again.
        },
      );
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [approvalId, settle]);

  /** The card closes before the owner confirmed: the save is taken back instead of being left waiting. */
  const abandon = useCallback(() => {
    if (!approvalId) return;
    send({ type: 'contacts.cancelSave', approvalId }).catch(() => {
      // Left waiting it counts for nothing (an unconfirmed address is not saved), and the next save replaces it.
    });
  }, [approvalId]);

  const retry = useCallback(() => {
    if (step.name !== 'failed') return;
    if (step.check) setStep({ name: 'review', check: step.check });
    else {
      setStep({ name: 'checking' });
      setAttempt((n) => n + 1);
    }
  }, [step]);

  return { step, save, retry, abandon };
}
