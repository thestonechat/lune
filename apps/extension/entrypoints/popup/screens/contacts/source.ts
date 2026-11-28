import type { ContactAddress } from '@lune/core/contracts';

/** "app.slack.com" → "Slack". */
function siteName(url: string | null): string | null {
  if (!url) return null;
  try {
    const name = new URL(url).hostname.replace(/^(www|app)\./, '').split('.')[0] ?? '';
    return name ? name.charAt(0).toUpperCase() + name.slice(1) : null;
  } catch {
    return null;
  }
}

/** "From Slack via browser": where an address came from, in plain words. */
export function sourceLabel(a: ContactAddress): string {
  switch (a.source) {
    case 'extension': {
      const site = siteName(a.sourceUrl);
      return site ? `From ${site} via browser` : 'From the browser extension';
    }
    case 'qr':
      return 'Scanned from a QR code';
    case 'merchant':
      return 'Saved at checkout';
    case 'contact_share':
      return 'Shared with you';
    case 'seed':
      return 'Added at setup';
    case 'manual':
      return 'Pasted by you';
  }
}
