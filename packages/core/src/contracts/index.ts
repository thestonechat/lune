/**
 * Lune API contracts — zod schemas + inferred types shared by the server, the PWA and the extension.
 * Import from "@lune/core/contracts". Browser-safe: depends only on zod.
 *
 * Conventions
 *   - Every schema is `<name>Schema`; its type is `<Name>` (`agentResponseSchema` → `AgentResponse`).
 *   - Token amounts are base-unit integers as decimal STRINGS ("20000000" = 20 tUSD); balance deltas may be
 *     negative. Convert with `formatUnits` / `parseUnits`; the server uses bigint internally. USD values and
 *     prices are display-only numbers.
 *   - `Money` = `{ token, amount }` so an amount always says what it is in.
 *   - Ids are UUIDs, timestamps are ISO-8601 UTC strings, binary is base64 (WebAuthn fields: base64url).
 *   - Addresses/signatures parse to the branded `SolanaAddress` / `SolanaSignature` from "@lune/core/types".
 *   - Enum values mirror the Postgres enums in supabase/migrations.
 *   - Errors: non-2xx with `ApiError`. Auth: `Authorization: Bearer <session token>`. The apps also send their
 *     clock's zone (`timezoneHeader()`, sessions.ts).
 *
 * Endpoints (request → response)
 *   agent      POST /api/agent                AgentRequest → AgentResponse   (first draft — the streaming chat protocol,
 *                                              its events and widgets are defined by @lune/agent)
 *   wallet     GET  /api/wallet               → WalletOverview
 *              GET  /api/activity?cursor=     → ActivityPage
 *              GET  /api/activity/:id         → ActivityItem
 *              GET  /api/allowance            → Allowance | null
 *              PUT  /api/allowance            AllowanceUpdateRequest → Approval (update_allowance)
 *              GET  /api/rules                → Rule[]
 *              GET  /api/rules/runs           → RuleRun[]
 *              POST /api/rules/:id/pause | /resume → Rule
 *              GET  /api/cron/automations     → { due, runs }   the rule runner; `Authorization: Bearer $CRON_SECRET`, not a session
 *   send       POST /api/send                 SendRequest → Approval (payment)          see send.ts (Receive = wallet.vaultAddress)
 *   swap       GET  /api/swap/tokens          → SwapToken[]                             see swap.ts
 *              POST /api/swap/quote           SwapQuoteRequest → SwapQuote
 *              POST /api/swap                 SwapRequest → Approval (swap)
 *   market     GET  /api/market/:mint/history?range= → TokenHistory              see market.ts
 *   contacts   see contacts.ts     approvals  see approvals.ts (+ signing.ts for the prepare → sign → submit flow)
 *   devices    see pairing.ts (add a device by QR from a device that owns the wallet, or join from the new device)
 *   sessions   see sessions.ts
 */
export * from "./common";
export * from "./wallet";
export * from "./signing";
export * from "./approvals";
export * from "./contacts";
export * from "./agent";
export * from "./sessions";
export * from "./pairing";
export * from "./send";
export * from "./swap";
export * from "./market";
