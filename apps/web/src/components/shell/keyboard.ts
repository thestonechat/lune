"use client";

import { isTextField } from "@lune/ui/focus";
import { useEffect, useSyncExternalStore } from "react";

/** The part of the screen left visible above the iOS keyboard, in layout-viewport pixels. */
export type KeyboardArea = { top: number; height: number };

/** iOS animates the keyboard away in about 250 ms; the safety re-check after a blur waits that out. */
const SETTLE_MS = 350;
/** Long enough for iOS to apply the one-pixel scroll before it is undone (a few frames). */
const NUDGE_MS = 100;

let area: KeyboardArea | null = null;
const listeners = new Set<() => void>();

const unzoomed = (vv: VisualViewport) => Math.abs(vv.scale - 1) < 0.01;

/**
 * The keyboard is up while a text field has focus and the unzoomed visual viewport is clearly shorter than the
 * layout viewport (iOS doesn't resize the layout viewport for it). No focused field means no keyboard, whatever
 * `visualViewport` still reports.
 */
function measure(): KeyboardArea | null {
  const vv = window.visualViewport;
  if (!vv || !unzoomed(vv) || !isTextField(document.activeElement) || window.innerHeight - vv.height < 120) return null;
  return { top: vv.offsetTop, height: vv.height };
}

function sync() {
  const next = measure();
  if (next?.top !== area?.top || next?.height !== area?.height) {
    area = next;
    document.documentElement.toggleAttribute("data-keyboard", !!next);
    for (const notify of listeners) notify();
  }
  const vv = window.visualViewport;
  if (nudging || isTextField(document.activeElement) || (vv && !unzoomed(vv))) return;
  // Nobody typing: the page belongs at its origin. iOS scrolls the window to show a focused field and can leave
  // that offset behind once the keyboard is gone, which lifts the whole shell off the bottom of the screen.
  if (window.scrollY !== 0 || (vv?.offsetTop ?? 0) !== 0) window.scrollTo(0, 0);
  if (rested.width !== window.innerWidth) rested = { width: window.innerWidth, height: Math.max(window.innerHeight, fullHeight()) };
  else rested.height = Math.max(rested.height, window.innerHeight);
}

/** The height an iOS Home Screen app's viewport should have: the whole screen in this orientation (0 anywhere else). */
function fullHeight() {
  if ((navigator as { standalone?: boolean }).standalone !== true) return 0;
  const { width, height } = window.screen;
  return window.innerWidth < window.innerHeight ? Math.max(width, height) : Math.min(width, height);
}

/** What the layout viewport should measure with no keyboard: the screen, or the tallest it has been at this width. */
let rested = { width: 0, height: 0 };
let nudging = false;

/**
 * iOS can lay a Home Screen app out shorter than the screen (WebKit 301994; globals.css gives the root its height for
 * that) and keep the viewport short after the keyboard, until the document is scrolled. The document never scrolls
 * here, so while the viewport is short and nobody is typing, it is scrolled one pixel and back (html gets the pixel of
 * range for that moment; the body is fixed, so nothing on screen moves). Runs on discrete events only, never in a loop.
 */
function recover() {
  if (nudging || isTextField(document.activeElement) || rested.width !== window.innerWidth || window.innerHeight >= rested.height) return;
  nudging = true;
  const root = document.documentElement;
  root.style.height = "calc(100% + 1px)";
  window.scrollTo(0, 1);
  setTimeout(() => {
    window.scrollTo(0, 0);
    root.style.height = "";
    nudging = false;
    sync();
  }, NUDGE_MS);
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

/** The visible area while the keyboard is up, null while it's down (for UI that rides on the keyboard). */
export const useKeyboard = () => useSyncExternalStore(subscribe, () => area, () => null);

/**
 * App-wide, mounted once: tracks the keyboard (`html[data-keyboard]` while it's up, which hides the tab bar), puts
 * the page back at its origin whenever nobody is typing, and gets back a viewport the keyboard left short.
 */
export function useKeyboardGuard() {
  useEffect(() => {
    const vv = window.visualViewport;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const afterBlur = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        sync();
        recover();
      }, SETTLE_MS);
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      sync();
      recover();
    };
    window.addEventListener("resize", sync);
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);
    window.addEventListener("scroll", sync, { passive: true });
    document.addEventListener("focusout", afterBlur);
    document.addEventListener("visibilitychange", onVisible);
    sync();
    recover();
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", sync);
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
      window.removeEventListener("scroll", sync);
      document.removeEventListener("focusout", afterBlur);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
}
