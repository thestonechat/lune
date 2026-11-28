/** User-Agent Client Hints: Chromium only, not in TypeScript's DOM types yet. */
interface UserAgentData {
  brands?: { brand: string }[];
  platform?: string;
}

const FALLBACK = 'Browser extension';
/** Generic or grease brands ("Chromium", "Not_A Brand") say nothing about which browser this is. */
const GENERIC_BRAND = /chromium|not.?a.?brand/i;
const SHORT_NAMES: Record<string, string> = { 'Google Chrome': 'Chrome', 'Microsoft Edge': 'Edge' };

/** What this browser calls itself to the owner who decides on the join: "Chrome on macOS", "Edge on Windows". */
export function deviceLabel(): string {
  const data = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  const brand = data?.brands?.find(({ brand }) => !GENERIC_BRAND.test(brand))?.brand;
  if (!brand) return FALLBACK;
  const name = SHORT_NAMES[brand] ?? brand;
  return (data?.platform ? `${name} on ${data.platform}` : name).slice(0, 64);
}
