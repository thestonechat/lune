"use client";

import { Check, ScanFace } from "lucide-react";
import { cn } from "./cn";
import { buttonClass } from "./button";

export type FaceIdState = "idle" | "scanning" | "done";

/** Primary owner-signature control. Visual stand-in for the native passkey sheet while it is up. */
export function FaceIdButton({
  state,
  onPress,
  label = "Approve with Face ID",
  doneLabel = "Approved",
  disabled,
}: {
  state: FaceIdState;
  onPress: () => void;
  label?: string;
  doneLabel?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled || state !== "idle"}
      aria-live="polite"
      className={cn(buttonClass({ variant: state === "done" ? "accent" : "primary", size: "lg", block: true }), "disabled:opacity-100")}
    >
      <span className="relative inline-flex size-6 items-center justify-center">
        {state === "done" ? (
          <Check className="size-6" aria-hidden />
        ) : (
          <>
            <ScanFace className={cn("size-6", state === "scanning" && "animate-shimmer")} aria-hidden />
            {state === "scanning" && <span aria-hidden className="absolute -inset-1.5 animate-orbit rounded-full border-2 border-transparent border-t-current" />}
          </>
        )}
      </span>
      {state === "scanning" ? "Confirming…" : state === "done" ? doneLabel : label}
    </button>
  );
}
