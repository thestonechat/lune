import { useEffect, useState, type FocusEvent } from 'react';

/**
 * Calls `onDone` `ms` after `enabled` turns on, paused while the pointer moves over the element or one of its controls
 * has focus (the timer restarts in full when the pause ends). Spread the returned handlers on the element.
 */
export function useAutoClose(enabled: boolean, ms: number, onDone: () => void) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (enabled !== wasEnabled) {
    // A pointer resting where the card was clicked shouldn't count as hovering the new state.
    setWasEnabled(enabled);
    setHovered(false);
  }
  const paused = hovered || focused;

  useEffect(() => {
    if (!enabled || paused) return;
    const timer = setTimeout(onDone, ms);
    return () => clearTimeout(timer);
  }, [enabled, paused, ms, onDone]);

  return {
    onPointerMove: () => setHovered(true),
    onPointerLeave: () => setHovered(false),
    // The dialog container itself is focused programmatically; only a focused control means someone is reading.
    onFocus: (e: FocusEvent<HTMLElement>) => setFocused(e.target !== e.currentTarget),
    onBlur: (e: FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
    },
  };
}
