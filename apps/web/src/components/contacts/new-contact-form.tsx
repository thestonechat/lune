"use client";

import { ClipboardPaste } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { asSolanaAddress } from "@lune/core/types";
import { useLookalikeCheck, useSaveContact } from "@/hooks/use-contacts";
import { useHydrated } from "@/hooks/use-hydrated";
import { isSolanaAddress } from "@/lib/lookalike";
import { Field, fieldAria, inputClass } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { ConfirmWithFaceId } from "@/components/approval/confirm-with-face-id";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { LookalikeVerdict } from "./lookalike-verdict";

const clean = (v: string) => v.replace(/\s+/g, "");

function NewContactForm({ initialName, initialAddress, onSaved }: { initialName: string; initialAddress: string; onSaved: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [address, setAddress] = useState(clean(initialAddress));
  const [showErrors, setShowErrors] = useState({ name: false, address: !!initialAddress });
  const [pasteFailed, setPasteFailed] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const save = useSaveContact();

  const valid = isSolanaAddress(address);
  const { data: verdict } = useLookalikeCheck(valid ? address : null);

  const nameError = showErrors.name && !name.trim() ? "Add a name so you — and Lune — can find them." : null;
  const addressError = !showErrors.address
    ? null
    : !address
      ? "Paste the Solana address you want to save."
      : !valid
        ? "That isn’t a Solana address. Check you copied all of it."
        : null;
  const blocked = !verdict || verdict.verdict === "known" || (verdict.verdict === "lookalike" && !confirmed);

  const changeAddress = (value: string) => {
    setAddress(clean(value));
    setConfirmed(false);
  };

  const paste = async () => {
    try {
      changeAddress(await navigator.clipboard.readText());
      setPasteFailed(false);
      setShowErrors((s) => ({ ...s, address: true }));
    } catch {
      setPasteFailed(true);
    }
  };

  const submit = () => {
    setShowErrors({ name: true, address: true });
    if (!name.trim() || !valid || blocked) return;
    save.mutate({ name: name.trim(), address: asSolanaAddress(address) });
  };

  const signed = () => {
    if (!save.data) return;
    onSaved();
    const id = save.data.contact.id;
    setTimeout(() => router.replace(`/contacts/${id}`), 500);
  };

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {/* Locked once the approval exists: Face ID confirms exactly what was saved. */}
      <fieldset disabled={!!save.data} className="space-y-5">
        <Field id="contact-name" label="Name" error={nameError}>
          <input
            {...fieldAria("contact-name", nameError)}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => setShowErrors((s) => ({ ...s, name: true }))}
            placeholder="Nika"
            maxLength={64}
            autoComplete="off"
            className={inputClass(!!nameError)}
          />
        </Field>

        <Field
          id="contact-address"
          label="Solana address"
          error={addressError}
          hint={pasteFailed ? "Couldn’t read your clipboard — long-press the field and paste." : "Lune checks it against everyone you’ve saved."}
          action={
            <button type="button" onClick={paste} className="-mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-[14px] font-medium text-accent hover:bg-accent-soft">
              <ClipboardPaste className="size-4" aria-hidden />
              Paste
            </button>
          }
        >
          <textarea
            {...fieldAria("contact-address", addressError, true)}
            value={address}
            onChange={(e) => changeAddress(e.target.value)}
            onBlur={() => setShowErrors((s) => ({ ...s, address: true }))}
            rows={2}
            placeholder="7Nka…Qp9F"
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            className={`${inputClass(!!addressError)} resize-none font-mono text-[15px] leading-snug tracking-tight break-all`}
          />
        </Field>

        {valid && <LookalikeVerdict check={verdict} confirmed={confirmed} onConfirm={setConfirmed} />}
      </fieldset>

      {save.isError && <Notice tone="danger" title="Couldn’t save">{save.error.message}</Notice>}

      <div className="space-y-2.5 pt-1">
        {save.data ? (
          <ConfirmWithFaceId approvalId={save.data.approval.id} doneLabel="Saved" unchanged="Nothing was added." onDone={signed} />
        ) : (
          <Button type="submit" size="lg" block disabled={(valid && blocked) || save.isPending}>
            {save.isPending ? "Saving…" : verdict?.verdict === "lookalike" ? "Save anyway" : "Save"}
          </Button>
        )}
      </div>
    </form>
  );
}

/** Search params are URL data: read them only after hydration so the route stays in the prerendered shell. */
export function NewContact() {
  return useHydrated() ? <PrefilledNewContact /> : <Skeleton className="h-72 rounded-card" />;
}

/** Prefills from `?name=&address=` (dev switcher, extension handoff). Starts fresh after a save, even though the route stays alive. */
function PrefilledNewContact() {
  const params = useSearchParams();
  const [round, setRound] = useState(0);
  const saved = useRef(false);
  useLayoutEffect(
    () => () => {
      if (!saved.current) return;
      saved.current = false;
      setRound((r) => r + 1);
    },
    [],
  );
  return (
    <NewContactForm
      key={`${params.toString()}#${round}`}
      initialName={params.get("name") ?? ""}
      initialAddress={params.get("address") ?? ""}
      onSaved={() => (saved.current = true)}
    />
  );
}
