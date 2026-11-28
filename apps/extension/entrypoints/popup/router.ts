import type { PairingCreated } from '@lune/core/contracts';
import type { SwapPair } from '@lune/ui/wallet';
import { create } from 'zustand';

export type Route =
  | { name: 'home' }
  | { name: 'activity' }
  | { name: 'contacts' }
  | { name: 'contact'; id: string }
  | { name: 'approvals' }
  | { name: 'approval'; id: string }
  /** `initial` reuses an existing pairing (dev scenarios) instead of creating one. */
  | { name: 'pairing'; initial?: PairingCreated }
  /** Let a new device in with the code it shows ("I already have Lune" on that device). */
  | { name: 'add-device' }
  | { name: 'settings' }
  | { name: 'send' }
  /** `pair` opens the form on it (a token's Buy / Sell). */
  | { name: 'swap'; pair?: SwapPair }
  /** One token (`id` = its mint): chart, position, Buy / Sell. */
  | { name: 'token'; id: string }
  | { name: 'receive' };

interface RouterState {
  stack: Route[];
  /** 1 = forward, -1 = back; drives the slide direction. */
  direction: 1 | -1;
  push: (route: Route) => void;
  back: () => void;
  reset: (route?: Route) => void;
}

/** Popup navigation: a small in-memory stack (the popup has no URL bar). */
export const useRouter = create<RouterState>((set) => ({
  stack: [{ name: 'home' }],
  direction: 1,
  push: (route) => set((s) => ({ stack: [...s.stack, route], direction: 1 })),
  back: () => set((s) => ({ stack: s.stack.length > 1 ? s.stack.slice(0, -1) : s.stack, direction: -1 })),
  reset: (route = { name: 'home' }) => set({ stack: [route], direction: -1 }),
}));

export const useRoute = () => useRouter((s) => s.stack[s.stack.length - 1]!);

export function routeKey(route: Route): string {
  return 'id' in route ? `${route.name}:${route.id}` : route.name;
}
