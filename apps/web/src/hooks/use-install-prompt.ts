"use client";

import { useSyncExternalStore } from "react";

type InstallPromptEvent = Event & { prompt: () => Promise<void> };
export type InstallTarget = { os: "ios" | "android"; inApp: boolean };

let deferred: InstallPromptEvent | null = null;
let installed = false;
let target: InstallTarget | null | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// Chrome fires this once, early in the page's life: listen from module load so a screen mounted later still gets it.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    notify();
  });
}

/** A phone or tablet browser that could put Lune on the Home Screen; null when installed, on desktop, or on the server. */
function detect(): InstallTarget | null {
  const ua = navigator.userAgent;
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (standalone || (!ios && !/Android/.test(ua))) return null;
  return { os: ios ? "ios" : "android", inApp: /FBAN|FBAV|Instagram|Line\/|Snapchat|musical_ly|BytedanceWebview|LinkedInApp/.test(ua) };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getTarget = () => (installed ? null : (target ??= detect()));
const getDeferred = () => deferred;

/** Where Lune could be installed, and Chrome's own install prompt once it offered one (`prompt` shows it, at most once). */
export function useInstallPrompt() {
  const where = useSyncExternalStore(subscribe, getTarget, () => null);
  const event = useSyncExternalStore(subscribe, getDeferred, () => null);
  if (!where) return null;
  const prompt = event
    ? () => {
        void event.prompt();
        deferred = null;
        notify();
      }
    : null;
  return { ...where, prompt };
}
