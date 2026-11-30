/**
 * @lune/ui/focus — keeping text fields from lingering as the focused element.
 *
 * iOS shows its "Undo Typing" alert (Shake to Undo) whenever the page has typing history and the phone moves. WebKit
 * keeps that history page-wide: it survives blur, clearing the value and even removing the field (only a reload drops
 * it), so the page can't erase it. What it can do is not leave a field focused that nobody is typing in: no autofocus
 * on touch screens, and editing ends when the user drags the page, leaves the screen or hides the app.
 */
import { type RefObject, useEffect } from "react";

/** A mouse or trackpad: autofocus helps there, while on a phone it only parks focus in a field nobody tapped. */
export const isFinePointer = () => typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;

/** A field that brings up the software keyboard. */
export const isTextField = (el: Element | null): el is HTMLElement =>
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
