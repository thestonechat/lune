"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";

type Theme = "night" | "day";

const KEY = "lune.theme";
const root = () => document.documentElement;

/** Tracks the `data-theme` attribute the root layout sets before paint. */
const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(root(), { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
};
const getTheme = (): Theme => (root().dataset.theme === "light" ? "day" : "night");

function setTheme(theme: Theme) {
  if (theme === "day") root().setAttribute("data-theme", "light");
  else root().removeAttribute("data-theme");
  try {
    if (theme === "day") localStorage.setItem(KEY, "light");
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked (private mode) — the choice still applies for this visit
  }
}

const options = [
  { value: "night", label: "Night", Icon: Moon },
  { value: "day", label: "Day", Icon: Sun },
] as const;

/** Night / Day segmented control. Night is the default. */
export function ThemeSwitch() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => "night" as Theme);
  return (
    <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-2 gap-1 rounded-card border border-line bg-surface p-1">
      {options.map(({ value, label, Icon }) => {
        const selected = theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setTheme(value)}
            className={cn(
              "inline-flex h-11 items-center justify-center gap-2 rounded-[10px] text-[15px] font-medium transition-colors",
              selected ? "bg-accent-soft text-ink ring-1 ring-accent/30" : "text-muted hover:text-ink",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}
