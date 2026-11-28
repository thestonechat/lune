import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

// Single source of env for the monorepo: the root .env. Forced: by the time this file runs Next has already
// loaded (and cached) the env of apps/web, and an unforced call for another directory is a no-op.
loadEnvConfig(fileURLToPath(new URL("../..", import.meta.url)), process.env.NODE_ENV !== "production", console, true);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // A screen's shell only changes with a deploy: once fetched (lib/prefetch.ts) it serves the whole visit.
    staleTimes: { static: Infinity },
    // The app renders in the browser only (components/shell/providers.tsx); dev's instant-navigation check reads
    // that as a route that cannot render and would report every screen.
    instantInsights: { validationLevel: "manual-warning" },
  },
  transpilePackages: ["@lune/agent", "@lune/core", "@lune/db", "@lune/ui"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
