"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * On-device viewport readout for keyboard/layout bugs a desktop browser can't reproduce. Off by default. On with
 * `?debug=vv` (remembered), or five taps on Settings → Version (the installed app has no address bar); off with
 * `?debug=off`, the × or five more taps.
 */
const KEY = "lune.debug.vv";
const EVENT = "lune:debug-vv";

const stored = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

function setViewportDebug(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: on }));
}

let taps: number[] = [];
/** Five taps within two seconds flip the overlay. */
export function tapViewportDebug() {
  const now = Date.now();
  taps = [...taps.filter((t) => now - t < 2000), now];
  if (taps.length < 5) return;
  taps = [];
  setViewportDebug(!stored());
}

const px = (n: number | undefined) => (n === undefined ? "–" : String(Math.round(n * 10) / 10));

/** The last few innerHeight values since launch (the first one kept), each with when and on which event it was seen. */
type Sample = { h: number; at: number; on: string };
const HISTORY = 5;
let launch: Sample | null = null;
let history: Sample[] = [];

function sample(on: string) {
  const h = window.innerHeight;
  const at = performance.now();
  launch ??= { h, at, on };
  if (history.at(-1)?.h !== h) history = [...history, { h, at, on }].slice(-HISTORY);
}

// From module load (app launch), whether or not the readout is showing, so it can tell how the height got where it is.
if (typeof window !== "undefined") {
  sample("launch");
  window.addEventListener("resize", () => sample("resize"));
  window.visualViewport?.addEventListener("resize", () => sample("vv"));
  window.addEventListener("scroll", () => sample("scroll"), { passive: true });
  document.addEventListener("focusout", () => setTimeout(() => sample("blur"), 400));
  document.addEventListener("visibilitychange", () => sample(document.visibilityState));
}

const fmt = (s: Sample) => `${s.h} @${(s.at / 1000).toFixed(1)}s ${s.on}`;

/** The safe-area insets as CSS resolves them right now. */
function insets() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);height:100lvh";
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const out = { top: parseFloat(style.paddingTop), bottom: parseFloat(style.paddingBottom), lvh: probe.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) };
  probe.remove();
  return out;
}

function readout(): [string, string][] {
  const vv = window.visualViewport;
  const tab = document.querySelector("nav[aria-label=Main]")?.getBoundingClientRect();
  const active = document.activeElement;
  const safe = insets();
  sample("tick");
  return [
    ["innerH", px(window.innerHeight)],
    ["outerH", px(window.outerHeight)],
    ["screenH", `${px(window.screen.height)} × ${px(window.screen.width)}`],
    ["100lvh", px(safe.lvh)],
    ["safe t/b", `${px(safe.top)} / ${px(safe.bottom)}`],
    ["vv.h", px(vv?.height)],
    ["vv.top", px(vv?.offsetTop)],
    ["vv.pageTop", px(vv?.pageTop)],
    ["scrollY", px(window.scrollY)],
    ["clientH", px(document.documentElement.clientHeight)],
    ["body.h", px(document.body.getBoundingClientRect().height)],
    ["tab.bottom", tab && tab.height > 0 ? `${px(tab.bottom)} (${px(tab.bottom - window.innerHeight)})` : "hidden"],
    ["keyboard", document.documentElement.hasAttribute("data-keyboard") ? "up" : "down"],
    ["focus", active && active !== document.body ? active.tagName.toLowerCase() : "–"],
    ["launchH", launch ? fmt(launch) : "–"],
    ...history.map((s, i): [string, string] => [`h${i + 1}`, fmt(s)]),
  ];
}

export function ViewportDebug() {
  const [on, setOn] = useState(false);
  const [rows, setRows] = useState<[string, string][]>([]);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("debug");
    if (param === "vv" || param === "off") setViewportDebug(param === "vv");
    setOn(stored());
    const onToggle = (e: Event) => setOn((e as CustomEvent<boolean>).detail);
    window.addEventListener(EVENT, onToggle);
    return () => window.removeEventListener(EVENT, onToggle);
  }, []);

  useEffect(() => {
    if (!on) return;
    const tick = () => setRows(readout());
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [on]);

  if (!on) return null;
  return (
    <div className="fixed top-[max(env(safe-area-inset-top),12px)] right-2 z-[80] rounded-xl border border-line bg-surface/90 py-1.5 pr-1 pl-2.5 font-mono text-[10px] leading-[1.45] text-ink backdrop-blur">
      <button type="button" onClick={() => setViewportDebug(false)} aria-label="Hide viewport readout" className="float-right -mt-1 ml-1 inline-flex size-6 items-center justify-center text-muted">
        <X className="size-3.5" aria-hidden />
      </button>
      {rows.map(([k, v]) => (
        <div key={k}>
          <span className="text-muted">{k}</span> {v}
        </div>
      ))}
    </div>
  );
}
