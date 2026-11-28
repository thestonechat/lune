"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { joinCodeSchema } from "@lune/core/contracts";
import { Button } from "@/components/ui/button";
import { Field, fieldAria, inputClass } from "@/components/ui/field";
import { PairHeading, PairShell } from "@/components/pair/pair-shell";
import { useAcceptJoin } from "@/hooks/use-join";
import { isApiError } from "@/lib/api/client";

/**
 * You → Link a device: type the code the new device shows. Submitting accepts it (with this passkey's sign request),
 * so the review at /link/<code> needs one Face ID tap. Typing the code is the deliberate step a scanned QR lacks.
 */
export function LinkCodeEntry() {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [touched, setTouched] = useState(false);
  const parsed = joinCodeSchema.safeParse(typed);
  const accept = useAcceptJoin();
  const error =
    touched && !parsed.success
      ? "A code is 8 letters and digits, like K7QM-2XD4."
      : isApiError(accept.error, "expired")
        ? "This code expired or was already used. Ask for a new one on the new device."
        : (accept.error?.message ?? null);

  const submit = () => {
    setTouched(true);
    if (parsed.success) accept.mutate(parsed.data, { onSuccess: (_join, code) => router.push(`/link/${code}`) });
  };

  return (
    <PairShell eyebrow="Link a device">
      <form
        noValidate
        className="flex flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex-1 pt-10 pb-6">
          <PairHeading title="Enter the code">On the new phone or browser, open Lune and choose “I already have Lune”, then “Link this device”.</PairHeading>
          <div className="mt-8">
            <Field id="join-code" label="Code" error={error}>
              <input
                {...fieldAria("join-code", error)}
                value={typed}
                onChange={(e) => (setTyped(e.target.value), accept.reset())}
                onBlur={() => setTouched(typed !== "")}
                placeholder="K7QM-2XD4"
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="one-time-code"
                spellCheck={false}
                maxLength={12}
                className={`${inputClass(!!error)} text-center font-mono text-[22px] tracking-[0.14em] uppercase`}
              />
            </Field>
          </div>
        </div>
        <div className="pb-2">
          <Button type="submit" variant="accent" size="lg" block disabled={!typed || accept.isPending || accept.isSuccess}>
            {accept.isPending || accept.isSuccess ? "Opening request…" : "Review request"}
          </Button>
        </div>
      </form>
    </PairShell>
  );
}
