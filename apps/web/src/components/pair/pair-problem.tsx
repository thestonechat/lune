import { Clock, QrCode, ShieldX, type LucideIcon } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { PairHeading } from "./pair-shell";

const problems: Record<"expired" | "join-expired" | "rejected" | "error", { Icon: LucideIcon; tone: string; title: string; body: string }> = {
  expired: { Icon: Clock, tone: "border-warn/35 bg-warn/10 text-warn", title: "This code expired", body: "Make a new QR in the extension: Add to phone." },
  "join-expired": { Icon: Clock, tone: "border-warn/35 bg-warn/10 text-warn", title: "This code expired", body: "Codes work once, for a few minutes. Start over on the new device to get a new one." },
  rejected: { Icon: ShieldX, tone: "border-danger/40 bg-danger/10 text-danger", title: "Your browser said no", body: "Nothing was added. Make a new QR to try again." },
  error: { Icon: QrCode, tone: "border-line bg-surface-2 text-muted", title: "Couldn't check this code", body: "Check your connection and try again." },
};

/** Dead ends with one clear way forward. */
export function PairProblem({ kind, onRetry }: { kind: keyof typeof problems; onRetry?: () => void }) {
  const p = problems[kind];
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center pb-10" role={kind === "rejected" ? "alert" : "status"}>
        <span className={cn("inline-flex size-20 items-center justify-center rounded-[24px] border", p.tone)}>
          <p.Icon className="size-9" strokeWidth={1.6} aria-hidden />
        </span>
        <PairHeading title={p.title}>{p.body}</PairHeading>
      </div>
      <div className="pb-2">
        {onRetry ? (
          <Button variant="secondary" size="lg" block onClick={onRetry}>
            Try again
          </Button>
        ) : (
          <ButtonLink href="/" variant="secondary" size="lg" block>
            Open Lune
          </ButtonLink>
        )}
      </div>
    </>
  );
}
