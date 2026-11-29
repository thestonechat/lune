"use client";

import { useIsMutating } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useStoredJoin } from "@/hooks/use-join";
import type { NewOwner } from "@/hooks/use-me";
import type { Approval } from "@/lib/api/types";
import { cn } from "@/components/ui/cn";
import { press } from "@/components/ui/motion";
import { Screen } from "@/components/ui/screen";
import { AllowanceStep } from "./allowance-step";
import { DoneStep } from "./done-step";
import { ExistingStep } from "./existing-step";
import { PasskeyStep } from "./passkey-step";
import { SwitchOnStep } from "./switch-on-step";
import { WelcomeStep } from "./welcome-step";

type Step = "welcome" | "existing" | "passkey" | "allowance" | "switch-on" | "done";
const numbered: Step[] = ["welcome", "passkey", "allowance", "switch-on"];

/**
 * Demo step 1: name → passkey (Face ID) → daily limit → wallet created → Face ID again to put the AI's limit
 * on-chain → Home. No seed phrase. Once the wallet exists there is no way back, only forward or skip.
 */
export function OnboardingFlow() {
  const [chosen, setStep] = useState<Step>("welcome");
  // A join request this tab started (and a reload interrupted) resumes where it waits.
  const [join] = useStoredJoin();
  const step = join ? "existing" : chosen;
  const [owner, setOwner] = useState<NewOwner | null>(null);
  const [approval, setApproval] = useState<Approval | null>(null);
  const index = numbered.indexOf(step);
  // No going back while a step is still working (passkey, wallet creation, sign-in, join): its result would land on the wrong screen.
  const busy = useIsMutating() > 0;

  return (
    <Screen tabbed={false} className="flex flex-col">
      {index > 0 && <StepHeader index={index} onBack={approval || busy ? undefined : () => setStep(numbered[index - 1])} />}
      {step === "existing" && !join && <StepHeader onBack={busy ? undefined : () => setStep("welcome")} />}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          className="flex flex-1 flex-col"
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0, transition: { duration: 0.28, ease: "easeOut" } }}
          exit={{ opacity: 0, x: -24, transition: { duration: 0.16, ease: "easeIn" } }}
        >
          {step === "welcome" && <WelcomeStep onStart={() => setStep("passkey")} onExisting={() => setStep("existing")} />}
          {step === "existing" && <ExistingStep />}
          {step === "passkey" && (
            <PasskeyStep
              created={owner}
              onCreated={(next) => {
                setOwner(next);
                setStep("allowance");
              }}
            />
          )}
          {step === "allowance" && owner && (
            <AllowanceStep
              owner={owner}
              onDone={(next) => {
                setApproval(next);
                setStep("switch-on");
              }}
              onRestart={() => {
                setOwner(null);
                setStep("passkey");
              }}
            />
          )}
          {step === "switch-on" && approval && <SwitchOnStep approval={approval} onDone={() => setStep("done")} />}
          {step === "done" && <DoneStep />}
        </motion.div>
      </AnimatePresence>
    </Screen>
  );
}

/** Back + progress; without `index` (off the numbered path, e.g. "I already have Lune") just Back. */
function StepHeader({ index, onBack }: { index?: number; onBack?: () => void }) {
  return (
    <div className="flex min-h-11 items-center gap-3 pt-2">
      {onBack ? (
        <button type="button" onClick={onBack} aria-label="Back" className={`-ml-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink transition-[background-color,transform] duration-150 hover:bg-surface-2 ${press}`}>
          <ChevronLeft className="size-6" aria-hidden />
        </button>
      ) : (
        <span aria-hidden className="-ml-2.5 size-11 shrink-0" />
      )}
      {index !== undefined && (
        <>
          <div className="flex flex-1 gap-1.5" aria-hidden>
            {numbered.map((s, i) => (
              <span key={s} className={cn("h-1 flex-1 rounded-full transition-colors duration-300", i <= index ? "bg-accent" : "bg-line")} />
            ))}
          </div>
          <span className="w-11 text-right font-mono text-[11px] tracking-[0.08em] text-muted tabular-nums">
            <span className="sr-only">Step </span>
            {index + 1}/{numbered.length}
          </span>
        </>
      )}
    </div>
  );
}
