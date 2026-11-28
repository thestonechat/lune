"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Database, FlaskConical, Moon, RotateCcw, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { resetDemo, scenarioGroups, scenarios } from "@/lib/api/mock/scenarios";
import { clearPersistedCache } from "@/lib/query-client";
import { sessionToken } from "@/lib/session";
import { dataSource, saveDataSource } from "@/lib/source";
import { Button } from "@/components/ui/button";
import { SectionTitle } from "@/components/ui/card";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";

const THEME_KEY = "lune.theme";

const subscribeTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
};
const isLight = () => document.documentElement.dataset.theme === "light";

/** Same contract as the pre-paint script in app/layout.tsx: `lune.theme = "light"` or nothing (night). */
function setTheme(light: boolean) {
  if (light) document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  try {
    if (light) localStorage.setItem(THEME_KEY, "light");
    else localStorage.removeItem(THEME_KEY);
  } catch {
    // storage unavailable — the theme still applies for this session
  }
}

/** Switching the data source reloads with no cache, so nothing from the other side survives (lib/source.ts). */
function switchSource() {
  saveDataSource(dataSource() === "mock" ? "real" : "mock");
  clearPersistedCache();
  window.location.reload();
}

/** Dev-only scenario switcher (see dev-scenarios-loader.tsx): jump the mock state + route to any demo moment. */
export function DevScenarios() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const qc = useQueryClient();
  const light = useSyncExternalStore(subscribeTheme, isLight, () => false);
  // Client-only component (ssr: false), and the source only changes with a reload.
  const source = dataSource();

  /**
   * Scenarios live on the mock: coming from real data, they force it and load the page fresh. So does one that signs
   * out (otherwise the current screen's sign-in gate redirects before the scenario's route opens).
   */
  const run = (go: () => string) => {
    const switching = dataSource() !== "mock";
    const session = sessionToken();
    saveDataSource("mock");
    const url = go();
    if (switching || sessionToken() !== session) {
      clearPersistedCache();
      return window.location.assign(url);
    }
    void qc.resetQueries();
    setOpen(false);
    router.push(url);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Dev scenarios"
        className="fixed bottom-[calc(max(env(safe-area-inset-bottom),12px)+120px)] left-0 z-[45] inline-flex h-11 w-7 items-center justify-center rounded-r-xl border border-l-0 border-line bg-surface/85 text-muted opacity-70 shadow-lg backdrop-blur transition-opacity hover:opacity-100"
      >
        <FlaskConical className="size-4" aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Dev scenarios">
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="sm" onClick={() => run(resetDemo)}>
            <RotateCcw className="size-4" aria-hidden />
            Reset demo data
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setTheme(!light)}>
            {light ? <Moon className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />}
            {light ? "Switch to night" : "Switch to day"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="col-span-2"
            aria-label={`The app uses ${source} data. Switch to ${source === "mock" ? "real" : "mock"}`}
            onClick={switchSource}
          >
            <Database className="size-4" aria-hidden />
            Data: <span className={source === "mock" ? "text-accent" : "text-muted"}>mock</span> /{" "}
            <span className={source === "real" ? "text-accent" : "text-muted"}>real</span>
          </Button>
        </div>
        {scenarioGroups.map((group) => (
          <section key={group} className="mt-4">
            <SectionTitle>{group}</SectionTitle>
            <ListGroup>
              {scenarios
                .filter((s) => s.group === group)
                .map((s) => (
                  <ListRow key={s.id} title={s.label} onClick={() => run(s.run)} chevron className="min-h-12 py-2.5" />
                ))}
            </ListGroup>
          </section>
        ))}
        <p className="mt-4 mb-2 text-center font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Development only · not in production builds</p>
      </Sheet>
    </>
  );
}
