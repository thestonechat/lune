/** Web app origin (pairing links, approval pages). Override with WXT_APP_URL in apps/extension/.env. */
export const APP_URL: string = (import.meta.env.WXT_APP_URL as string | undefined) ?? 'http://localhost:3000';

export const SOLANA_CLUSTER = 'devnet';

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=${SOLANA_CLUSTER}`;
}

export function explorerAddressUrl(address: string): string {
  return `https://explorer.solana.com/address/${address}?cluster=${SOLANA_CLUSTER}`;
}

export function pairingUrl(code: string): string {
  return `${APP_URL.replace(/\/$/, '')}/pair/${encodeURIComponent(code)}`;
}
