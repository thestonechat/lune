/**
 * The service worker (public/sw.js) keeps the app's pages and scripts on the device, so opening Lune never waits on
 * the network. Production only: a dev server changes under it, so there one left by a production build is removed.
 */
export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (process.env.NODE_ENV === "production") void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  else void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((registration) => void registration.unregister()));
}
