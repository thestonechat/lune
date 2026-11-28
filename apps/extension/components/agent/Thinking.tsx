import { motion } from 'motion/react';
import { useEffect, useState } from 'react';

const SHOW_AFTER_MS = 400;

/**
 * Before the first event (and during longer pauses): a small moon with an orbiting agent. Static under reduced motion.
 * Mounts only after a short pause so quick gaps between tool steps don't shift the transcript.
 * `detail` = the model's latest thinking; its last line is shown, muted and truncated.
 */
export function Thinking({ detail }: { detail?: string | null }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  const line = detail?.trim().split('\n').at(-1)?.trim();

  return (
    <motion.div className="flex h-6 min-w-0 items-center gap-2 text-[13px] text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} aria-hidden>
      <span className="relative size-5 shrink-0">
        <span className="absolute inset-[6px] rounded-full bg-accent" />
        <motion.span className="absolute inset-0" animate={{ rotate: 360 }} transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }}>
          <span className="absolute top-0 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-accent/70" />
        </motion.span>
      </span>
      <span className="shrink-0">Thinking…</span>
      {line && <span className="truncate text-muted/80">{line}</span>}
    </motion.div>
  );
}
