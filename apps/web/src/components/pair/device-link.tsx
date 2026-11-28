"use client";

import { Check, Laptop, Smartphone, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/components/ui/cn";

export type LinkState = "idle" | "linking" | "linked";

/** Browser ⟷ this iPhone, with the connection between them. Decorative: the screen's copy says the same. */
export function DeviceLink({ state, browser }: { state: LinkState; browser: string }) {
  return (
    <div aria-hidden className="flex items-start justify-center gap-2">
      <Device Icon={Laptop} label={browser} active={state === "linked"} />
      <div className="relative mt-8 flex h-px w-24 items-center justify-center">
        <span className={cn("absolute inset-x-0 border-t transition-colors duration-500", state === "linked" ? "border-accent" : state === "linking" ? "border-transparent" : "border-dashed border-line")} />
        {state === "linking" && (
          <span className="relative flex w-full justify-between px-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className="size-1.5 animate-breathe rounded-full bg-accent" style={{ animationDelay: `${i * 140}ms` }} />
            ))}
          </span>
        )}
        {state === "linked" && (
          <motion.span
            className="relative inline-flex size-7 items-center justify-center rounded-full bg-accent text-bg ring-4 ring-bg"
            initial={{ scale: 0 }}
            animate={{ scale: 1, transition: { type: "spring", damping: 12, stiffness: 300, delay: 0.15 } }}
          >
            <Check className="size-4" strokeWidth={2.75} />
          </motion.span>
        )}
      </div>
      <Device Icon={Smartphone} label="This iPhone" active={state !== "idle"} />
    </div>
  );
}

function Device({ Icon, label, active }: { Icon: LucideIcon; label: string; active: boolean }) {
  return (
    <div className="flex w-24 flex-col items-center gap-2 text-center">
      <span className={cn("inline-flex size-16 items-center justify-center rounded-2xl border transition-colors duration-500", active ? "border-accent/40 bg-accent-soft text-accent" : "border-line bg-surface-2 text-muted")}>
        <Icon className="size-7" strokeWidth={1.6} />
      </span>
      <span className="text-[12px] leading-tight text-muted">{label}</span>
    </div>
  );
}
