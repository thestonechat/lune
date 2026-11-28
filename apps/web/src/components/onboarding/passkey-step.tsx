"use client";

import { Check, CloudCheck, KeyRound, ScanFace, ShieldCheck, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { FaceIdButton } from "@/components/ui/face-id-button";
import { useCreatePasskey, useMe, usePasskeyOptions, type NewOwner } from "@/hooks/use-me";
import { UNNAMED_OWNER } from "@lune/core/contracts";
import { createPasskey } from "@/lib/passkey";
import { PasskeyNotice } from "@/components/approval/passkey-notice";

const perks: { Icon: LucideIcon; title: string }[] = [
  { Icon: KeyRound, title: "Nothing to write down" },
  { Icon: CloudCheck, title: "Backed up by iCloud Keychain" },
  { Icon: ShieldCheck, title: "Can't be phished" },
];

/** "No seed phrase" as a feature: the passkey is the owner key. */
export function PasskeyStep({ created, onCreated }: { created: NewOwner | null; onCreated: (owner: NewOwner) => void }) {
  const { data: me } = useMe();
  const create = useCreatePasskey();
  const nameId = useId();
  const [name, setName] = useState<string | null>(null);
  // Two taps: "Continue" fetches the passkey options for this name, then Face ID starts right inside the second tap.
  const [submitted, setSubmitted] = useState<string | null>(null);
  const value = name ?? created?.displayName ?? (me?.user.displayName === UNNAMED_OWNER ? undefined : me?.user.displayName) ?? "";
  const displayName = value.trim();
  const options = usePasskeyOptions(submitted);
  const ready = !!options.data && submitted === displayName;
  const state = created || create.isSuccess ? "done" : create.isPending ? "scanning" : "idle";

  const submit = () => (submitted === displayName ? void options.refetch() : setSubmitted(displayName));
  const press = () => {
    if (!options.data) return;
    const { token } = options.data;
    create.mutate(createPasskey(options.data.options), {
      // Let the "done" state land before moving on.
      onSuccess: (registration) => window.setTimeout(() => onCreated({ displayName, registration, token }), 650),
    });
  };
  const error = create.error ?? options.error;

  return (
    <>
      <div className="flex flex-1 flex-col pt-8 pb-6">
        <FaceGlyph state={state} />
        <h1 className="mt-6 font-display text-[38px] leading-[1.05] tracking-[-0.015em] text-balance">Your face is the key.</h1>
        <p className="mt-2 text-[15px] text-muted text-pretty">A passkey on this iPhone owns your wallet. No seed phrase.</p>
        <Card className="mt-6 divide-y divide-line">
          {perks.map(({ Icon, title }) => (
            <div key={title} className="flex items-center gap-3 px-4 py-3.5">
              <Icon className="size-5 shrink-0 text-accent" aria-hidden />
              <p className="text-[15px] font-medium leading-snug">{title}</p>
            </div>
          ))}
        </Card>
        <label htmlFor={nameId} className="mt-6 mb-2 block text-[14px] font-medium">
          What should Lune call you?
        </label>
        <input
          id={nameId}
          value={value}
          onChange={(e) => setName(e.target.value)}
          disabled={state !== "idle"}
          autoComplete="given-name"
          maxLength={40}
          placeholder="Your name"
          className="h-12 w-full rounded-[14px] border border-line bg-surface-2 px-4 text-[16px] text-ink outline-none placeholder:text-muted focus:border-accent-deep disabled:opacity-60"
        />
      </div>
      <div className="space-y-3 pb-2">
        {error && <PasskeyNotice error={error} failedTitle="Couldn't create your passkey" unchanged="Nothing was created." />}
        {created ? (
          <Button variant="accent" size="lg" block onClick={() => onCreated(created)}>
            Continue
          </Button>
        ) : ready ? (
          <FaceIdButton state={state} onPress={press} label="Create passkey with Face ID" doneLabel="Passkey created" disabled={options.isFetching} />
        ) : (
          <Button variant="accent" size="lg" block onClick={submit} disabled={!displayName || options.isFetching}>
            {options.isFetching ? "Getting ready…" : "Continue"}
          </Button>
        )}
        <p className="text-center text-[13px] text-muted">Saved as “{displayName || "you"} · Lune” in iCloud Keychain</p>
      </div>
    </>
  );
}

export function FaceGlyph({ state }: { state: "idle" | "scanning" | "done" }) {
  return (
    <div className="relative inline-flex size-24 items-center justify-center">
      <span aria-hidden className={cn("absolute inset-0 rounded-full border transition-colors duration-300", state === "done" ? "border-ok/40 bg-ok/10" : "border-accent/25 bg-accent-soft")} />
      {state === "scanning" && <span aria-hidden className="absolute -inset-1.5 animate-orbit rounded-full border-2 border-transparent border-t-accent" />}
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state === "done" ? "done" : "face"}
          className={cn("relative", state === "done" ? "text-ok" : "text-accent")}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1, transition: { type: "spring", damping: 16, stiffness: 320 } }}
          exit={{ scale: 0.6, opacity: 0, transition: { duration: 0.12 } }}
        >
          {state === "done" ? <Check className="size-11" aria-hidden /> : <ScanFace className={cn("size-12", state === "scanning" && "animate-shimmer")} aria-hidden strokeWidth={1.5} />}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
