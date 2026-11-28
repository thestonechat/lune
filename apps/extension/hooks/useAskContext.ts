import { useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { SelectionContext } from '@/lib/agent/context';
import { ASK_CONTEXT_KEY, askContextSchema } from '@/lib/messaging';

/** A hand-off older than this was never picked up (the panel failed to open) — don't surface it later. */
const MAX_AGE_MS = 60_000;

type SessionListener = Parameters<typeof browser.storage.session.onChanged.addListener>[0];

/** Takes (and clears) the "Ask Lune about this" selection staged by the background, on open and whenever a new one lands. */
export function useAskContext() {
  const [context, setContext] = useState<SelectionContext | null>(null);

  useEffect(() => {
    const take = async () => {
      const raw: unknown = (await browser.storage.session.get(ASK_CONTEXT_KEY))[ASK_CONTEXT_KEY];
      if (raw === undefined) return;
      await browser.storage.session.remove(ASK_CONTEXT_KEY);
      const parsed = askContextSchema.safeParse(raw);
      const selection = parsed.data?.selection.trim();
      if (parsed.success && selection && Date.now() - parsed.data.at < MAX_AGE_MS) setContext({ selection, url: parsed.data.url, title: parsed.data.title });
    };
    void take();
    const onChanged: SessionListener = (changes) => {
      if (changes[ASK_CONTEXT_KEY]?.newValue !== undefined) void take();
    };
    browser.storage.session.onChanged.addListener(onChanged);
    return () => browser.storage.session.onChanged.removeListener(onChanged);
  }, []);

  const dismiss = useCallback(() => setContext(null), []);
  return { context, dismiss };
}
