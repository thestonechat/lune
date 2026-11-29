"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { StatusBarScrim } from "@/components/shell/status-bar-scrim";
import { cn } from "./cn";
import { press } from "./motion";

/**
 * A screen: it fills the area its layout gives it (above the tab bar, or the whole viewport) and scrolls inside
 * itself, since the document never scrolls. The column is clear of the notch and the side insets. `tabbed` clears
 * the Ask tab's raised button; `footer` is for a screen whose content ends in its own footer that already clears the
 * home indicator (a sticky action bar).
 */
export function Screen({ children, tabbed = true, footer = false, className }: { children: ReactNode; tabbed?: boolean; footer?: boolean; className?: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <div ref={scroller} data-screen-scroller className="absolute inset-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]">
      <main className={cn("mx-auto min-h-full w-full max-w-md px-gutter pt-safe", tabbed ? "pb-10" : !footer && "pb-safe", className)}>{children}</main>
      <StatusBarScrim scroller={scroller} />
    </div>
  );
}

/** Back affordance: history back when we came from inside the app, else the fallback href. */
export function BackButton({ fallback = "/", label = "Back" }: { fallback?: string; label?: string }) {
  const router = useRouter();
  return (
    <Link
      href={fallback}
      onClick={(e) => {
        if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) {
          e.preventDefault();
          router.back();
        }
      }}
      aria-label={label}
      className={cn("-ml-2.5 inline-flex size-11 items-center justify-center rounded-full text-ink transition-[background-color,transform] duration-150 hover:bg-surface-2", press)}
    >
      <ChevronLeft className="size-6" aria-hidden />
    </Link>
  );
}

const titleClass = "font-display text-[38px] leading-[1.05] tracking-[-0.015em] text-balance";

/**
 * `inline` puts the title on the back button's row, right after the chevron (money flows: Send, Swap, Receive).
 * `aside` sits on the big title's own row, which is positioned (for popovers).
 */
export function ScreenHeader({
  title,
  back,
  action,
  aside,
  subtitle,
  inline = false,
}: {
  title: ReactNode;
  back?: string;
  action?: ReactNode;
  aside?: ReactNode;
  subtitle?: ReactNode;
  inline?: boolean;
}) {
  if (inline)
    return (
      <header className="mb-5 flex min-h-11 items-center gap-1 pt-2">
        {back && <BackButton fallback={back} />}
        <InlineTitle>{title}</InlineTitle>
        {action && <div className="ml-auto">{action}</div>}
      </header>
    );
  return (
    <header className="mb-6 pt-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        {back ? <BackButton fallback={back} /> : <span />}
        {action}
      </div>
      {aside ? (
        <div className="relative mt-1 flex items-center gap-1">
          <h1 className={cn("min-w-0", titleClass)}>{title}</h1>
          {aside}
        </div>
      ) : (
        <h1 className={cn("mt-1", titleClass)}>{title}</h1>
      )}
      {subtitle && <p className="mt-1.5 text-[15px] text-muted text-pretty">{subtitle}</p>}
    </header>
  );
}

/** A screen title sized to share a row with the back button. */
export function InlineTitle({ children }: { children: ReactNode }) {
  return <h1 className="min-w-0 truncate font-display text-[28px] leading-none tracking-[-0.01em]">{children}</h1>;
}
