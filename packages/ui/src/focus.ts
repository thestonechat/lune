/**
 * @lune/ui/focus — keeping text fields from lingering as the focused element.
 *
 * iOS shows its "Undo Typing" alert (Shake to Undo) whenever the page has typing history and the phone moves. WebKit
 * keeps that history page-wide: it survives blur, clearing the value and even removing the field (only a reload drops
 * it), so the page can't erase it. What it can do is not leave a field focused that nobody is typing in: no autofocus
 * on touch screens, and editing ends when the user drags the page, leaves the screen or hides the app.
 * It also puts the page back in place after the iOS keyboard closes (`useRestoreViewportAfterKeyboard`).
 */
import { type RefObject, useEffect } from "react";

/** A mouse or trackpad: autofocus helps there, while on a phone it only parks focus in a field nobody tapped. */
export const isFinePointer = () => typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;

const isTextField = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["button", "checkbox", "radio", "range", "submit", "reset", "file", "color"].includes(el.type)) || (el instanceof HTMLElement && el.isContentEditable);

/** Blurs the focused text field, if any (the keyboard goes down). */
export function endEditing() {
  const active = document.activeElement;
  if (isTextField(active)) active.blur();
}

/** Focuses the field on mount, on desktop only (see `isFinePointer`). */
export function useDesktopAutoFocus(ref: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    if (enabled && isFinePointer()) ref.current?.focus({ preventScroll: true });
  }, [ref, enabled]);
}

/**
 * App-wide: ends editing when the user drags anywhere outside the focused field (like dismissing a chat keyboard by
 * scrolling), when the screen changes (`screenKey`), and when the app is hidden (phone put down, app switcher).
 */
export function useEndEditingWhenIdle(screenKey?: string) {
  useEffect(() => {
    const onTouchMove = (event: TouchEvent) => {
      const active = document.activeElement;
      if (isTextField(active) && !(event.target instanceof Node && active.contains(event.target))) active.blur();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") endEditing();
    };
    document.addEventListener("touchmove", onTouchMove, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", endEditing);
    return () => {
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", endEditing);
    };
  }, []);

  useEffect(() => endEditing, [screenKey]);
}

/** The keyboard takes at least this much height; less is browser chrome (URL bar) changing size. */
const KEYBOARD_MIN_PX = 120;
/** iOS animates the keyboard away in ~250ms; the layout is settled after this. */
const KEYBOARD_SETTLE_MS = 320;

/**
 * App-wide: puts the page back where it belongs once the iOS keyboard has closed.
 *
 * iOS doesn't resize the page for the keyboard: it scrolls the layout and visual viewports to bring the field into
 * view (on a screen that can't scroll, past its end). When the keyboard goes, that offset can linger until the next
 * touch scroll, so `position: fixed; bottom: 0` (the tab bar) floats above the true bottom with a gap. Scrolling to
 * the nearest valid position (0 on a screen that doesn't scroll) resets both viewports; done after the keyboard has
 * finished closing and only if no text field took focus meanwhile, so the composer still rides the open keyboard.
 */
export function useRestoreViewportAfterKeyboard() {
  useEffect(() => {
    const vv = window.visualViewport;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const restore = () => {
      if (isTextField(document.activeElement)) return;
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo(window.scrollX, Math.min(window.scrollY, max));
    };
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => requestAnimationFrame(restore), KEYBOARD_SETTLE_MS);
    };
    let keyboardOpen = false;
    const onResize = () => {
      if (!vv) return;
      const open = window.innerHeight - vv.height > KEYBOARD_MIN_PX;
      if (keyboardOpen && !open) later();
      keyboardOpen = open;
    };
    document.addEventListener("focusout", later);
    vv?.addEventListener("resize", onResize);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("focusout", later);
      vv?.removeEventListener("resize", onResize);
    };
  }, []);
}
