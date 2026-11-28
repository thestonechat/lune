"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * false during SSR and the hydration render, true after. Gate data that may already be cached when a
 * late-hydrating segment renders (e.g. `useMe`, which the OnboardingGate fetches first) to avoid mismatches.
 */
export const useHydrated = () => useSyncExternalStore(noopSubscribe, () => true, () => false);
