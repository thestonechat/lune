import { describePasskeyError } from "@/lib/owner-sign";
import { Notice } from "@/components/ui/notice";

/** A failed Face ID step, told apart: cancelled (just retry), no passkeys here (insecure context), or the server's reason. */
export function PasskeyNotice({ error, failedTitle, unchanged }: { error: unknown; failedTitle: string; unchanged: string }) {
  const failure = describePasskeyError(error);
  if (failure.kind === "cancelled") {
    return (
      <Notice tone="warn" title="Face ID was cancelled">
        {unchanged} Try again when you&apos;re ready.
      </Notice>
    );
  }
  if (failure.kind === "unsupported") {
    return (
      <Notice tone="danger" title="Passkeys need https or localhost">
        This page was opened over plain http, where Face ID isn&apos;t available.
      </Notice>
    );
  }
  return (
    <Notice tone="danger" title={failedTitle}>
      {failure.message}
    </Notice>
  );
}
