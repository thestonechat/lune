import type { Contact, ContactAddress } from "@/lib/api/types";

/** The address to show for a contact (the first one saved). */
export const primaryAddress = (c: Contact): ContactAddress | undefined => c.addresses[0];

const siteName = (url: string | null) => {
  if (!url) return null;
  try {
    const name = new URL(url).hostname.replace(/^(www|app)\./, "").split(".")[0];
    return name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    return null;
  }
};

/** "From Slack via browser" — where the address came from, in plain words. */
export function sourceLabel(a: ContactAddress) {
  switch (a.source) {
    case "extension": {
      const site = siteName(a.sourceUrl);
      return site ? `From ${site} via browser` : "From the browser extension";
    }
    case "qr":
      return "Scanned from a QR code";
    case "merchant":
      return "Saved at checkout";
    case "contact_share":
      return "Shared with you";
    case "seed":
      return "Added at setup";
    case "manual":
      return "Pasted by you";
  }
}
