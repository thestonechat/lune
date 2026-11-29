/**
 * The service worker (src/app/sw.js/route.ts) keeps the app's pages and scripts on the device, so opening Lune never
 * waits on the network. Production only: a dev server changes under it, so there one left by a production build is
 * removed.
 *
 * Every deploy ships a new worker. It is looked for when the app opens and each time it comes back to the front, and
 * takes over as soon as it is found; the page, still the old build, then reloads into the new one. Not under an open
 * sheet or text that is typed and not sent: then it reloads when the app is next put away, or brought back with
 * nothing in the way. And never while that would lose something for good (`busy`): the next open is the new build.
 */
import type { QueryClient } from "@tanstack/react-query";
import { useChatStore } from "@/stores/chat-store";
import { sessionToken } from "./session";
import { readTab, writeTab } from "./tab-storage";

/** When this tab last reloaded into a new build. */
const RELOADED_KEY = "lune.reloaded";
/** No second reload within a minute, whatever the worker does: one that changed nothing must not repeat itself. */
const RELOAD_GAP = 60_000;

/** On screen and lost by a reload: an open sheet, a field being typed in, a message not sent. */
const inFlow = () => document.querySelector('[aria-modal="true"], input:focus, textarea:focus') !== null || useChatStore.getState().draft.trim() !== "";

/**
 * Lost for good by a reload: Face ID or a request under way (each Face ID runs inside a mutation), and what a visitor
 * without a session has started — onboarding and linking a device keep their steps, and the new passkey, in the page.
 */
const busy = (client: QueryClient) => client.isMutating() > 0 || (sessionToken() === null && navigator.userActivation?.hasBeenActive === true);

/** Returns what stops it. */
export function registerServiceWorker(client: QueryClient): () => void {
  if (!("serviceWorker" in navigator)) return () => undefined;
  const workers = navigator.serviceWorker;
  if (process.env.NODE_ENV !== "production") {
    void workers.getRegistrations().then((all) => all.forEach((registration) => void registration.unregister()));
    return () => undefined;
  }
  // A device's first worker takes control too; only one that replaces another means this page is an old build.
  let controlled = workers.controller !== null;
  let outdated = false;
  const reload = () => {
    if (!outdated || busy(client) || (document.visibilityState === "visible" && inFlow())) return;
    if (Date.now() - Number(readTab(RELOADED_KEY)) < RELOAD_GAP) return;
    writeTab(RELOADED_KEY, Date.now());
    window.location.reload();
  };
  const onControl = () => {
    outdated = controlled;
    controlled = true;
    reload();
  };
  const registered = workers.register("/sw.js");
  const check = () => void registered.then((registration) => registration.update()).catch(() => undefined);
  const onVisibility = () => {
    if (document.visibilityState === "visible") check();
    reload();
  };
  check();
  workers.addEventListener("controllerchange", onControl);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    workers.removeEventListener("controllerchange", onControl);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
