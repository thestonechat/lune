import { Composer, useVoiceMessages, VoiceBubble, type VoiceTransport } from '@lune/ui/chat';
import { AnimatePresence } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import type { AgentChat } from '@/hooks/useAgentChat';
import { runningTool, type ChatBlock, type TurnBlock } from '@/lib/agent/chat';
import type { SelectionContext } from '@/lib/agent/context';
import { ChatWelcome } from './ChatWelcome';
import { ContextChip } from './ContextChip';
import { MessageList } from './MessageList';
import { SELECTION_SUGGESTIONS, STARTER_SUGGESTIONS, Suggestions } from './Suggestions';

/** One short status line for screen readers (the transcript itself is announced when an answer completes). */
function announcement(blocks: ChatBlock[]): string {
  const turn = blocks.findLast((b): b is TurnBlock => b.kind === 'turn');
  if (!turn) return '';
  if (turn.live) return runningTool(turn)?.label ?? 'Lune is thinking…';
  const notice = turn.parts.findLast((p) => p.kind === 'notice');
  return notice?.kind === 'notice' ? (notice.status === 'interrupted' ? 'Stopped' : "Lune couldn't finish") : 'Lune answered';
}

interface ChatPanelProps {
  chat: AgentChat;
  /** Selection handed over from a web page, sent along with the next message. */
  context: SelectionContext | null;
  onDismissContext: () => void;
}

const PLACEHOLDER = { idle: 'Ask Lune anything…', running: 'Add something while Lune works…' };

/** Chrome never shows the mic prompt in a side panel: a tab asks once for the extension, then closes. */
const grantMicrophone = () => void browser.tabs.create({ url: browser.runtime.getURL('/microphone.html') });

export function ChatPanel({ chat, context, onDismissContext }: ChatPanelProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  const [micBlocked, setMicBlocked] = useState(false);
  const { blocks, timeline, status, error, sending, send, stop, voice } = chat;
  // A voice message takes the selection attached when it is sent (after transcribing), like a typed one.
  const attached = useRef({ context, onDismissContext });
  useLayoutEffect(() => {
    attached.current = { context, onDismissContext };
  });
  const transport = useMemo<VoiceTransport>(
    () => ({
      transcribe: voice.transcribe,
      send: (text, recording) => {
        const { context: current, onDismissContext: dismiss } = attached.current;
        if (current) dismiss();
        return voice.send(text, recording, current ?? undefined);
      },
    }),
    [voice],
  );
  const voices = useVoiceMessages(timeline.items, transport);
  const running = status === 'running';
  const onMicBlocked = useCallback(() => setMicBlocked(true), []);

  useEffect(() => {
    if (context) input.current?.focus();
  }, [context]);

  const submit = (text: string) => {
    send(text, context ?? undefined);
    if (context) onDismissContext();
    input.current?.focus();
  };

  // The Stop button disappears once stopped; keep focus in the composer instead of dropping it to <body>.
  const halt = () => {
    stop();
    input.current?.focus();
  };

  const pending = voices.pending.map((p) => (
    <VoiceBubble
      key={p.key}
      peaks={p.clip.peaks}
      durationMs={p.clip.durationMs}
      source={() => Promise.resolve(p.url)}
      transcript={null}
      failure={p.failed ? { onRetry: () => void voices.retry(p), onDiscard: () => voices.discard(p.key) } : undefined}
      className="ml-auto max-w-[calc(100%-2.5rem)] motion-safe:animate-rise"
    />
  ));

  return (
    <>
      {blocks.length || pending.length ? (
        <MessageList blocks={blocks} running={running} pending={pending} />
      ) : (
        <ChatWelcome suggestions={context ? SELECTION_SUGGESTIONS : STARTER_SUGGESTIONS} onPick={submit} disabled={sending} />
      )}
      <div className="mx-auto grid w-full max-w-[560px] shrink-0 gap-2 px-3 pt-1 pb-3">
        {error && (
          <Callout tone="danger" title="Lune couldn't get that">
            {error}
          </Callout>
        )}
        {context && blocks.length > 0 && !running && <Suggestions items={SELECTION_SUGGESTIONS} onPick={submit} disabled={sending} />}
        <AnimatePresence initial={false}>{context && <ContextChip key="context" context={context} onDismiss={onDismissContext} />}</AnimatePresence>
        {micBlocked && (
          <Callout title="Let Lune hear you">
            <div className="grid justify-items-start gap-2">
              Chrome asks for the microphone in a tab. Allow it there once, then come back and record.
              <div className="flex gap-2">
                <Button size="sm" variant="accent" onClick={() => { grantMicrophone(); setMicBlocked(false); }}>
                  Allow microphone
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setMicBlocked(false)}>
                  Not now
                </Button>
              </div>
            </div>
          </Callout>
        )}
        <Composer
          value={draft}
          onChange={setDraft}
          running={running}
          onSend={submit}
          onStop={halt}
          onVoice={voices.record}
          onMicBlocked={onMicBlocked}
          inputRef={input}
          placeholder={PLACEHOLDER}
          size="sm"
          autoFocus
        />
      </div>
      <p className="sr-only" role="status">
        {announcement(blocks)}
      </p>
    </>
  );
}
