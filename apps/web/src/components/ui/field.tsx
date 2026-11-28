import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

/** Text input / textarea look. Pair with <Field> for the visible label + inline error. */
export const inputClass = (invalid = false) =>
  cn(
    "block w-full rounded-[14px] border bg-surface-2 px-4 py-3 text-[16px] text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-accent",
    invalid ? "border-danger/60" : "border-line",
  );

/** Visible label, optional action beside it (e.g. Paste), the control, then hint or error right under it. */
export function Field({
  id,
  label,
  action,
  hint,
  error,
  children,
}: {
  id: string;
  label: ReactNode;
  action?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex min-h-11 items-end justify-between gap-3 px-1">
        <label htmlFor={id} className="pb-1 text-[14px] font-medium text-ink">
          {label}
        </label>
        {action}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-2 flex items-start gap-1.5 px-1 text-[14px] text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-2 px-1 text-[13px] text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** aria wiring for a control inside <Field>. */
export const fieldAria = (id: string, error?: ReactNode, hint?: ReactNode) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined,
});
