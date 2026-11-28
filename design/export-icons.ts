/** Rasterize the Lune icon SVGs in design/icons into every size we ship.  bun run icons */
import sharp from "sharp";

const dir = new URL("./icons/", import.meta.url).pathname;
const jobs: [src: string, size: number, out: string][] = [
  ["lune-orbit-app.svg", 1024, "lune-orbit-1024.png"],   // master / App Store
  ["lune-orbit-app.svg", 512, "lune-orbit-512.png"],     // PWA manifest
  ["lune-orbit-app.svg", 192, "lune-orbit-192.png"],     // PWA manifest
  ["lune-orbit-app.svg", 180, "apple-touch-icon.png"],   // iOS home screen
  ["lune-orbit-rounded.svg", 128, "extension-128.png"],  // Chrome Web Store / extensions page
  ["lune-orbit-rounded.svg", 48, "extension-48.png"],
  ["lune-orbit-rounded.svg", 32, "favicon-32.png"],
  ["lune-orbit-rounded.svg", 16, "favicon-16.png"],
];

for (const [src, size, out] of jobs) {
  // Render the 100-unit viewBox at ≥2× the target, then downscale for crisp edges.
  await sharp(dir + src, { density: Math.ceil((size / 100) * 72 * 2) }).resize(size, size).png().toFile(dir + out);
}
console.log(`Exported ${jobs.length} PNGs to design/icons/`);
