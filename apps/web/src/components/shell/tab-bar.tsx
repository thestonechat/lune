"use client";

import { Activity, House, UserRound, Users } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";
import { LuneMark } from "@/components/ui/lune-mark";
import { press } from "@/components/ui/motion";
import { PrefetchLink } from "@/components/ui/prefetch-link";
import { usePendingApprovals } from "@/hooks/use-approvals";
import { useHydrated } from "@/hooks/use-hydrated";

const tabs = [
  { href: "/", label: "Home", Icon: House },
  { href: "/activity", label: "Activity", Icon: Activity },
  { href: "/ask", label: "Ask Lune", Icon: null },
  { href: "/contacts", label: "Contacts", Icon: Users },
  { href: "/settings", label: "You", Icon: UserRound },
] as const;

const isActive = (pathname: string | null, href: string) => (href === "/" ? pathname === "/" : !!pathname?.startsWith(href));

function Tabs({ pathname }: { pathname: string | null }) {
  const { data: pending } = usePendingApprovals();
  return (
    <ul className="mx-auto grid h-16 max-w-md grid-cols-5 items-center px-2">
      {tabs.map(({ href, label, Icon }) => {
        const active = isActive(pathname, href);
        return (
          <li key={href} className="flex justify-center">
            <PrefetchLink
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-12 min-w-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-[color,transform] duration-150",
                active ? "text-ink" : "text-muted hover:text-ink",
                Icon && press,
              )}
            >
              {Icon ? (
                <Icon className="size-[22px]" strokeWidth={active ? 2.1 : 1.75} aria-hidden />
              ) : (
                <span className={cn("-mt-6 mb-0.5 inline-flex size-14 items-center justify-center rounded-full bg-accent text-bg shadow-[0_8px_24px_-8px] shadow-accent/60 ring-4 ring-bg transition-transform duration-150", press, active && "bg-accent-strong")}>
                  <LuneMark className="size-8" />
                </span>
              )}
              {label}
              {href === "/" && !!pending?.length && (
                <span className="absolute top-1 right-3 inline-flex size-4.5 items-center justify-center rounded-full bg-warn text-[10px] font-semibold text-bg" aria-label={`${pending.length} pending approvals`}>
                  {pending.length}
                </span>
              )}
            </PrefetchLink>
          </li>
        );
      })}
    </ul>
  );
}

/** Pathname is URL data: read it only after hydration so the layout stays in the prerendered shell for every route. */
function ActiveTabs() {
  return <Tabs pathname={usePathname()} />;
}

export function TabBar() {
  const hydrated = useHydrated();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
      {hydrated ? <ActiveTabs /> : <Tabs pathname={null} />}
    </nav>
  );
}
