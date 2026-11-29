"use client";

import { Composer, useVoiceMessages, VoiceBubble } from "@lune/ui/chat";
import { Suspense, useCallback, useRef } from "react";
import { useAgentChat } from "@/hooks/use-agent-chat";
import { useChatStore } from "@/stores/chat-store";
import { AgentMenu } from "@/components/agent/agent-menu";
import { LuneAvatar } from "@/components/ui/avatar";
import { cn } from "@/components/ui/cn";
import { AutoAsk } from "./auto-ask";
import { MessageList } from "./message-list";
import { Unreachable } from "./unreachable";
import { useKeyboardViewport } from "./use-keyboard-viewport";

const PLACEHOLDER = { idle: "Ask Lune anything", running: "Add to this…" };

/**
 * Fills the screen area above the tab bar: the user's one conversation with Lune. With the iOS keyboard up it is
 * pinned to the visual viewport instead, so the composer rides directly on the keyboard, and drops back into the
 * screen area the moment the keyboard closes.
 */
export function ChatScreen() {
  const { timeline, busy, connection, send, stop, voice, retry } = useAgentChat();
  const voices = useVoiceMessages(timeline.items, voice);
  const keyboard = useKeyboardViewport();
  const draft = useChatStore((s) => s.draft);
  const setDraft = useChatStore((s) => s.setDraft);
  const input = useRef<HTMLTextAreaElement>(null);
  const prefill = useCallback((text: string) => {
    setDraft(text.endsWith(" ") ? text : `${text} `);
    requestAnimationFrame(() => {
      const el = input.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }, [setDraft]);
  return (
    <div
      className={keyboard ? "fixed inset-x-0 z-50" : "absolute inset-0"}
      style={keyboard ? { top: keyboard.top, height: keyboard.height } : undefined}
    >
      <main className="mx-auto flex h-full w-full max-w-md flex-col">
        <header className="flex items-center gap-3 border-b border-line/60 px-gutter pt-safe pb-2.5">
          <LuneAvatar size={36} />
          <h1 className="min-w-0 flex-1 font-display text-[26px] leading-none">Ask Lune</h1>
          <AgentMenu />
        </header>
        <MessageList
          timeline={timeline}
          busy={busy}
          onSend={send}
          pending={voices.pending.map((p) => (
            <VoiceBubble
              key={p.key}
              peaks={p.clip.peaks}
              durationMs={p.clip.durationMs}
              source={() => Promise.resolve(p.url)}
              transcript={null}
              failure={p.failed ? { onRetry: () => void voices.retry(p), onDiscard: () => voices.discard(p.key) } : undefined}
              className="ml-auto motion-safe:animate-rise"
            />
          ))}
          footer={connection === "unreachable" ? <Unreachable onRetry={retry} /> : undefined}
        />
        <div className={cn("px-gutter pt-2", keyboard ? "pb-2" : "pb-9")}>
          <Composer value={draft} onChange={setDraft} running={busy} onSend={send} onStop={stop} onVoice={voices.record} inputRef={input} placeholder={PLACEHOLDER} className="shadow-[0_8px_32px_-12px] shadow-bg" />
        </div>
      </main>
      <Suspense fallback={null}>
        <AutoAsk onSend={send} onDraft={prefill} />
      </Suspense>
    </div>
  );
}
