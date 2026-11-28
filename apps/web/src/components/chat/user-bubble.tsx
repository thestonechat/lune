import type { MessageVoice } from "@lune/agent/client";
import { VoiceBubble } from "@lune/ui/chat";
import { Clock } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/components/ui/cn";
import { loadVoice } from "@/lib/agent/voice";

/**
 * The owner's message, typed or spoken (`voice`: the recording, with `text` as its transcript). `pending`: sent while
 * Lune is working; the run picks it up after its current step (`user_message_delivered`). The hint fades in late so
 * the instant before a fresh run starts never flashes it.
 */
export function UserBubble({ text, voice, pending, className }: { text: string; voice: MessageVoice | null; pending: boolean; className?: string }) {
  return (
    <div className={cn("flex flex-col items-end gap-1", className)}>
      {voice ? (
        <VoiceBubble peaks={voice.peaks} durationMs={voice.durationMs} source={() => loadVoice(voice.audioId)} transcript={text} className={cn("transition-opacity", pending && "opacity-75 delay-500")} />
      ) : (
        <p className={cn("max-w-[85%] rounded-[20px] rounded-br-md bg-accent-soft px-4 py-2.5 text-[16px] leading-snug break-words whitespace-pre-wrap transition-opacity", pending && "opacity-75 delay-500")}>{text}</p>
      )}
      {pending && (
        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 0.2 }} className="inline-flex items-center gap-1 px-1 text-[12px] text-muted">
          <Clock className="size-3.5" aria-hidden />
          Queued · Lune reads it after this step
        </motion.span>
      )}
    </div>
  );
}
