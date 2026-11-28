/**
 * Where the app's data comes from: the real server (default) or the in-browser mock.
 * One switch for everything — REST (`lib/api/client.ts`), the chat transport and passkeys — so the two never mix.
 *
 * Selection: the dev scenario switcher's override (localStorage `lune.source`) beats `NEXT_PUBLIC_DATA_SOURCE=mock|real`,
 * which defaults to "real". Changing it reloads the page so no cached data from the other source survives.
 */
export type DataSource = "mock" | "real";

const KEY = "lune.source";
const envSource: DataSource = process.env.NEXT_PUBLIC_DATA_SOURCE === "mock" ? "mock" : "real";

export function dataSource(): DataSource {
  try {
    const saved = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
    if (saved === "mock" || saved === "real") return saved;
  } catch {
    // storage unavailable — use the build default
  }
  return envSource;
}

/** Dev override; `null` goes back to the build default. */
export function saveDataSource(source: DataSource | null) {
  try {
    if (source) window.localStorage.setItem(KEY, source);
    else window.localStorage.removeItem(KEY);
  } catch {
    // storage unavailable — the override lasts for this page only
  }
}
