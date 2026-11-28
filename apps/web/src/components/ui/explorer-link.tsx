import { ExternalLink } from "lucide-react";
import { shortAddress } from "@/lib/format";
import { cn } from "./cn";

/** Transaction signature in Geist Mono, linking to Solana Explorer (new tab). */
export function ExplorerLink({ href, signature, className }: { href: string; signature?: string | null; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn("-my-2 inline-flex min-h-11 items-center gap-1.5 font-mono text-[13px] font-medium text-accent hover:text-accent-strong", className)}
    >
      {signature ? shortAddress(signature, 6) : "Solana Explorer"}
      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">(opens Solana Explorer)</span>
    </a>
  );
}
