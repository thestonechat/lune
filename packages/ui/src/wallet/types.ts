/**
 * Send / Swap wire types — re-exported from the contracts (packages/core/src/contracts/send.ts, swap.ts).
 *
 *   POST /api/send          SendRequest      → Approval (payment, with simulation + warnings + fees)
 *   GET  /api/swap/tokens                    → SwapToken[]  (a Holding; logo = `token.iconUrl`)
 *   POST /api/swap/quote    SwapQuoteRequest → SwapQuote    (fee is part of `sell`, in the sold token; no slippage)
 *   POST /api/swap          SwapRequest      → Approval (swap)
 * The vault address for Receive is `WalletOverview.wallet.vaultAddress` (GET /api/wallet).
 */
export type { Fees, SendRequest, SwapQuote, SwapQuoteRequest, SwapRequest, SwapToken } from "@lune/core/contracts";
