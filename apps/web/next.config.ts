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
  // Compiled into the service worker (src/app/sw.js/route.ts), so each production build ships a new one. Constant in
  // dev, where no worker runs and a value that changed on every start would recompile everything.
  env: { BUILD_TIME: process.env.NODE_ENV === "production" ? Date.now().toString() : "dev" },
  // The deck (public/pitch) uses relative asset paths, so it only works when served as /pitch/index.html.
  redirects: async () => [{ source: "/pitch", destination: "/pitch/index.html", permanent: false }],
  transpilePackages:["@lune/agent", "@lune/core", "@lune/db", "@lune/ui"],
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
