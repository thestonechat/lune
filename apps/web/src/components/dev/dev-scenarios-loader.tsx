"use client";

import dynamic from "next/dynamic";

/** Dev-only. The whole branch is dead code in production builds, so the switcher never ships. */
export const DevScenarios =
  process.env.NODE_ENV === "development" ? dynamic(() => import("./dev-scenarios").then((m) => m.DevScenarios), { ssr: false }) : () => null;
