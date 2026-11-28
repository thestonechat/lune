import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lune",
    short_name: "Lune",
    description: "The wallet you can safely hand to an AI.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a111d",
    theme_color: "#0a111d",
    icons: [
      { src: "/icons/lune-orbit-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/lune-orbit-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/lune-orbit-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
