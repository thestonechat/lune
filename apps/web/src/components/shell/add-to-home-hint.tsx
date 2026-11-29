"use client";

import { Compass, Ellipsis, EllipsisVertical, Share, SquarePlus, X } from "lucide-react";
import { useState, type ComponentType } from "react";
import { cn } from "@/components/ui/cn";
import { LuneMark } from "@/components/ui/lune-mark";
import { press } from "@/components/ui/motion";
import { Sheet } from "@/components/ui/sheet";
import { useInstallPrompt, type InstallTarget } from "@/hooks/use-install-prompt";

const KEY = "lune.install.dismissed";
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

function snoozed() {
  try {
    return Date.now() - Number(localStorage.getItem(KEY)) < SNOOZE_MS;
  } catch {
    return false;
  }
}

type Step = [icon: ComponentType<{ className?: string }>, text: string, hint?: string];

function steps({ os, inApp }: InstallTarget): Step[] {
  const open: Step = [LuneMark, "Open Lune from your Home Screen"];
  if (inApp) return [[Ellipsis, "Tap the ··· menu"], [Compass, os === "ios" ? "Choose Open in Safari" : "Choose Open in browser"], [SquarePlus, "Then add it to your Home Screen"]];
  if (os === "ios") return [[Share, "Tap Share", "On iOS 26, it’s in the ··· menu"], [SquarePlus, "Choose Add to Home Screen"], open];
  return [[EllipsisVertical, "Tap the ⋮ menu"], [SquarePlus, "Choose Add to Home screen"], open];
}

/** Top-right pill in a phone browser: Chrome's install prompt when it offered one, else a sheet with the steps. Hidden for a few days once dismissed. */
export function AddToHomeHint({ className }: { className?: string }) {
  const install = useInstallPrompt();
  const [hidden, setHidden] = useState(snoozed);
  const [open, setOpen] = useState(false);
  if (!install || hidden) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
  };
  return (
    <div className={cn("flex h-9 shrink-0 items-center rounded-full border border-line bg-surface text-[13px] text-ink", className)}>
      <button
        type="button"
        onClick={install.prompt ?? (() => setOpen(true))}
        aria-haspopup={install.prompt ? undefined : "dialog"}
        className={cn("inline-flex h-full items-center gap-1.5 rounded-full pl-3.5 pr-0.5 font-medium transition-transform duration-150", press)}
      >
        <SquarePlus className="size-4 text-accent" aria-hidden />
        <span>
          <span className="max-[359px]:hidden">Add to </span>Home Screen
        </span>
      </button>
      <button type="button" onClick={dismiss} aria-label="Hide" className="inline-flex size-9 items-center justify-center rounded-full text-muted hover:text-ink">
        <X className="size-4" aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Add to Home Screen">
        <p className="-mt-2 mb-4 text-[15px] text-muted text-pretty">{install.inApp ? "This app’s browser can’t install Lune." : "Lune then opens full screen, like any app."}</p>
        <ol className="mb-2 divide-y divide-line rounded-card border border-line">
          {steps(install).map(([Icon, text, hint]) => (
            <li key={text} className="flex items-center gap-3 px-4 py-3 text-[15px]">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Icon className="size-5" aria-hidden />
              </span>
              <span>
                {text}
                {hint && <span className="block text-[13px] text-muted">{hint}</span>}
              </span>
            </li>
          ))}
        </ol>
      </Sheet>
    </div>
  );
}
