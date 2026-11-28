"use client";

import { HandCoins, ScanFace, ShieldCheck, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { LuneMark, Wordmark } from "@/components/ui/lune-mark";
import { useMe } from "@/hooks/use-me";

const points: { Icon: LucideIcon; title: string }[] = [
  { Icon: HandCoins, title: "The AI gets a daily limit, not your keys" },
  { Icon: ShieldCheck, title: "It only pays people you've saved" },
  { Icon: ScanFace, title: "No seed phrase, just Face ID" },
];

/** First screen: create a wallet, or "I already have Lune" (sign in, or link this device to a wallet). */
export function WelcomeStep({ onStart, onExisting }: { onStart: () => void; onExisting: () => void }) {
  const { data: me } = useMe();
  const router = useRouter();

  // Already signed in on this device (`me` only answers with a session): nothing to set up here.
  useEffect(() => {
    if (me) router.replace("/");
  }, [me, router]);

  return (
    <>
      <div className="flex flex-1 flex-col justify-center pt-10 pb-8">
        <span className="relative inline-flex size-20">
          <span aria-hidden className="absolute -inset-3 rounded-full bg-accent/20 blur-2xl" />
          <LuneMark className="relative size-20 text-accent" />
        </span>
        <h1 className="mt-6">
          <Wordmark className="text-[76px]" />
        </h1>
        <p className="mt-4 font-display text-[30px] leading-[1.12] text-balance">The wallet you can safely hand to an AI.</p>
        <ul className="mt-9 space-y-5">
          {points.map(({ Icon, title }) => (
            <li key={title} className="flex items-center gap-3.5">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 text-[15px] font-medium leading-snug">{title}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-3 pb-2">
        {me ? (
          <>
            <ButtonLink href="/" replace variant="accent" size="lg" block>
              Go to wallet
            </ButtonLink>
            <p className="text-center text-[14px] text-muted">You already have a Lune wallet on this device.</p>
          </>
        ) : (
          <>
            <Button variant="accent" size="lg" block onClick={onStart}>
              <ScanFace className="size-6" aria-hidden />
              Create wallet with Face ID
            </Button>
            <Button variant="ghost" size="lg" block onClick={onExisting}>
              I already have Lune
            </Button>
          </>
        )}
      </div>
    </>
  );
}
