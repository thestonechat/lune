"use client";

import { Check } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ButtonLink } from "@/components/ui/button";

/** Success moment, then into the wallet. */
export function DoneStep() {
  const router = useRouter();
  useEffect(() => {
    const t = window.setTimeout(() => router.replace("/"), 1800);
    return () => window.clearTimeout(t);
  }, [router]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center pb-2 text-center" role="status">
      <motion.span
        className="inline-flex size-24 items-center justify-center rounded-full border border-ok/40 bg-ok/10 text-ok"
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1, transition: { type: "spring", damping: 14, stiffness: 260 } }}
      >
        <Check className="size-12" aria-hidden />
      </motion.span>
      <h1 className="mt-7 font-display text-[40px] leading-[1.05] tracking-[-0.015em]">Your wallet is ready.</h1>
      <p className="mt-2 max-w-72 text-[15px] text-muted text-pretty">No seed phrase, just your Face ID.</p>
      <ButtonLink href="/" replace variant="secondary" size="lg" className="mt-10 w-full">
        Open wallet
      </ButtonLink>
    </div>
  );
}
