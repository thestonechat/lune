import type { SuggestNameRequest } from '@lune/core/contracts';
import { useEffect, useState } from 'react';
import { send } from '@/lib/messaging';

const CACHE_SIZE = 24;
/** Per page: reopening a card (or StrictMode's second mount) reuses the answer instead of asking again. */
const cache = new Map<string, Promise<string | null>>();

function suggestionFor(context: SuggestNameRequest): Promise<string | null> {
  const key = JSON.stringify(context);
  let answer = cache.get(key);
  if (!answer) {
    answer = send({ type: 'contacts.suggestName', context }).then(
      ({ name }) => name,
      () => {
        cache.delete(key);
        return null;
      },
    );
    cache.set(key, answer);
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  }
  return answer;
}

export interface NameSuggestion {
  /** Asked, not answered yet. */
  pending: boolean;
  /** What the page says this address is called; null when it doesn't say (or nothing was asked). */
  name: string | null;
}

/** Asks Lune for a name the moment the card opens; the field shows at once and fills in when the answer lands. */
export function useNameSuggestion(context: SuggestNameRequest | null): NameSuggestion {
  const [answer, setAnswer] = useState<{ context: SuggestNameRequest; name: string | null } | null>(null);
  useEffect(() => {
    if (!context) return;
    let live = true;
    void suggestionFor(context).then((name) => live && setAnswer({ context, name }));
    return () => {
      live = false;
    };
  }, [context]);
  const answered = !!context && answer?.context === context;
  return { pending: !!context && !answered, name: answered ? answer.name : null };
}
