"use client";

import { ScanLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatJoinCode, joinCodeSchema } from "@lune/core/contracts";
import { Button } from "@/components/ui/button";
import { Field, fieldAria, inputClass } from "@/components/ui/field";
import { QrScanner } from "@/components/ui/qr-scanner";
import { PairHeading, PairShell } from "@/components/pair/pair-shell";
import { useAcceptJoin } from "@/hooks/use-join";
import { isApiError } from "@/lib/api/client";

/** A new device's QR (`https://<host>/link/<code>`, any host) or a bare `XXXX-XXXX` code → the code; anything else → null. */
export function joinCodeFromQr(raw: string): string | null {
  const text = raw.trim();
  let code: string | undefined;
  try {
    code = /^\/link\/([^/?#]+)\/?$/.exec(new URL(text).pathname)?.[1];
  } catch {
    // Not a URL: a bare code, typed the way the new device shows it.
    code = /^[a-z0-9]{4}[-\s]?[a-z0-9]{4}$/i.test(text) ? text : undefined;
  }
  const parsed = code ? joinCodeSchema.safeParse(code) : null;
  return parsed?.success ? parsed.data : null;
}

/**
 * You → Link a device: scan the new device's QR code in the app, or type the code it shows. Either submits: it
 * accepts the request (with this passkey's sign request), so the review at /link/<code> needs one Face ID tap. Reaching
 * this screen on purpose and entering the code is the deliberate step that opening a scanned QR link lacks.
 */
export function LinkCodeEntry() {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [touched, setTouched] = useState(false);
  const [scanning, setScanning] = useState(false);
  const parsed = joinCodeSchema.safeParse(typed);
  const accept = useAcceptJoin();
  const error =
    touched && !parsed.success
      ? "A code is 8 letters and digits, like K7QM-2XD4."
      : isApiError(accept.error, "expired")
        ? "This code expired or was already used. Ask for a new one on the new device."
        : (accept.error?.message ?? null);

  const open = (code: string) => accept.mutate(code, { onSuccess: () => router.push(`/link/${code}`) });
  const submit = () => {
    setTouched(true);
    if (parsed.success) open(parsed.data);
  };
  const scanned = (code: string) => {
    setScanning(false);
    setTyped(formatJoinCode(code));
    setTouched(true);
    open(code);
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
          <PairHeading title="Link a device">
            On the new phone or browser, open Lune and choose “I already have Lune”, then “Link this device”. Scan its QR code, or type the code it shows.
          </PairHeading>
          <Button variant="secondary" size="lg" block className="mt-8" onClick={() => setScanning(true)} disabled={accept.isPending || accept.isSuccess}>
            <ScanLine className="size-5" aria-hidden />
            Scan QR code
          </Button>
          <div className="mt-6">
            <Field id="join-code" label="Or type the code" error={error}>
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
      <QrScanner open={scanning} onClose={() => setScanning(false)} onScan={scanned} parse={joinCodeFromQr} prompt="Point at the QR code on the new device" wrongCode="That's not a Lune code" />
    </PairShell>
  );
}
