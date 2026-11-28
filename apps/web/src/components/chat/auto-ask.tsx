"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Deep links into the chat, handled once and then dropped from the URL:
 * `/ask?q=…` sends the question (the rules screen's example), `/ask?draft=…` only prefills the composer ("Ask Lune to pay Nika").
 */
export function AutoAsk({ onSend, onDraft }: { onSend: (text: string) => void; onDraft: (text: string) => void }) {
  const params = useSearchParams();
  const q = params.get("q");
  const draft = params.get("draft");
  const router = useRouter();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    const key = q ? `q:${q}` : draft ? `draft:${draft}` : null;
    if (!key) {
      handled.current = null;
      return;
    }
    if (handled.current === key) return;
    handled.current = key;
    if (q) onSend(q);
    else if (draft) onDraft(draft);
    router.replace("/ask", { scroll: false });
  }, [q, draft, onSend, onDraft, router]);
  return null;
}
