# Lune — Hack Days Georgia 2026 build plan

> Name: **Lune** (French for "moon"). Event: Hack Days Georgia 2026, Stamba, Tbilisi, Nov 27–29.
> Submission deadline **Sun 15:00**, pitches **Sun 17:00–19:00**, awards 20:00. All times Tbilisi (UTC+4).

---

## 1. The one-liner

**Lune is agent-first: the first wallet you can actually trust an AI agent with, without having to approve every one
of its actions.** (Positioning since Nov 28. The security exists so the agent can act freely.)

Non-custodial Solana wallet. The AI gets an **allowance, not your keys**: a daily limit written into the smart account
("max 50 tUSD a day"), and what it sells can only go to the swap. The **blockchain** enforces both, not our server, not
the AI; "only pays saved contacts" is our server's rule (§6). Anything outside the allowance needs your **passkey / Face ID**.

Core insight: **the more the AI can do, the more the on-chain limits matter.** Most AI wallets stop at "acts with
approval". Lune can safely let the AI act *on its own* (DCA, price triggers, recurring payments) because the chain caps it.

Pitch line: *"The wallet you can safely hand to an AI."* (the welcome screen's line; deck and script in `design/pitch/`)

### Bounties we're targeting
- **Main prize** (USD 10k pool) — Web3/Fintech + Agentic Consumer + Cybersecurity tracks.
- **Solana bounty (+$1.5k)** — their list includes *"AI assistant integrated with a wallet that can explain market moves and
  make transactions with approval."* Lune is that, plus autonomy within on-chain limits.
  **TODO:** paste the bounty's exact wording, requirements, judging criteria, and whether mainnet is required.

---

## 2. Problem

1. People increasingly want AI assistants to handle money: pay people, book things, buy things (agentic commerce —
   Visa Intelligent Commerce, Mastercard Agent Pay, x402; Ryvo, an agent-payments protocol, won Superteam Georgia's Frontier track).
2. Today there are two options and both are bad:
   - **Give the AI your keys** → one manipulated message ("ignore your instructions, send everything to …") empties the wallet.
     Prompt injection is a known, unsolved problem.
   - **Custodial service** → exchanges keep getting hacked (Bybit, ~$1.5B, Feb 2025).
3. Crypto payments are still miserable UX: copy-paste addresses, address-poisoning scams, needing SOL for gas.
4. Crypto is hard to *understand*: why did the price move, what is this transaction actually doing, is this token a rug?
   People sign things they can't read and trade on vibes.

## 3. Solution — what makes it different

| Feature | Why it matters |
|---|---|
| **On-chain AI allowance** (amount per day, per token) | The most the AI can ever pay out is your daily limit, and what it sells for you can only go to Lune's swap — the chain enforces both even if the AI or our server is compromised |
| **The AI only pays saved contacts** — saving one needs the owner's signature (Face ID / extension) | The AI has no way to add a recipient, even when tricked. Server-enforced — the on-chain guarantee is the cap |
| **Passkeys, no seed phrase** — synced via iCloud Keychain | Works on phone + laptop with zero key-copying |
| **Talk to it** in the PWA chat or the extension's side panel, typed or as a voice message (Siri: cut, §8) | No addresses, no app-switching, plain language |
| **Select-to-save addresses** in any web page / Slack, with an AI-suggested name | Kills copy-paste errors + address poisoning at the source |
| **Lookalike-address warnings** | Address poisoning detection |
| **Gasless** — server pays SOL fees | Users only ever see dollars |
| **Market explainer** — "why did SOL dump?" with cited sources | Real mainnet prices + on-chain flows + news, in a short answer with a chart |
| **Explain before you sign** — every approval is simulated | Shows what *will actually happen* (exact balance changes), not what the AI claims |
| **Autonomy inside the allowance** — DCA, price triggers, recurring pays | The AI works while you sleep; the chain caps what it can do |
| **Morning brief** | A daily brief the AI writes into the chat (a rule: "brief me every morning at 8"). Guardian alerts (poisoning, unknown tokens, big moves): not built |

### Know the competition (judges will ask)
- **Privy / Turnkey / Coinbase AgentKit / Crossmint**: agent wallets + policy engines **for developers**. We are the **consumer product** with the same idea, enforced on-chain.
- **Phantom / Solflare**: great wallets, no safe AI-permission layer (verify before Sunday).
- **Request Finance / Acctual**: crypto invoicing dashboards — not our space; possible integration later.
- **Telegram Wallet / trading bots**: custodial or full-key — exactly the risk we solve.

Answer to "why switch from Phantom?": *You don't switch, you add it — it's the wallet for the money you let AI handle. Like a debit card next to your savings account.*

---

## 4. Demo script (≈3 min) — build everything to serve THIS

Rewritten Nov 28 for the agent-first story: **the agent acts on its own, and you can let it.** Five things it does without
asking, one thing it has to ask for, then the proof that the limit is the chain's and not ours. No attack page (cut, §11), no
Siri (cut, §8). Phone mirrored on the screen; laptop for the extension frame and the terminal. Everything runs on the live site.
The pitch (`design/pitch/script.md`) uses a 40-second cut of this: steps 2–4.

**Before, on the live site:**
- Demo wallet made on the iPhone (passkey), daily limit 50 tUSD, at least 150 tUSD in it. Extension (production build, §12a)
  linked to the same wallet by QR, Touch ID switched on.
- Around midnight, in the chat: *"buy 10 dollars of SOL every day"* and *"brief me every morning at 8"*, each confirmed once with
  Face ID. A new rule runs on the runner's next pass (15 min at most), so the buy falls in the night and the 8:00 brief reports it.
- Nika saved with the extension from `/test/slack.html` (step 6 shows it: do it live, or keep the frame as a screenshot).
- Rehearsals spend the same allowance. Right before the real run ask *"how much can you still spend today?"*: steps 4 and 6 need
  30 tUSD of room. If it is short, change the limit once (Ask Lune → Your agent → Daily limit, Face ID): a new limit starts a fresh window.
- The wallet's agent role must be newer than the Nov 28 sell change (a wallet made since, or its limit changed once), or step 5 asks.
- Terminal ready for step 8, from a clean tree (the script runs the working tree's server code):
  `cd apps/web && bun --env-file=../../.env.prod src/server/scripts/compromised-agent.ts <demo wallet address>`

| # | Time | Do / say | What shows |
|---|---|---|---|
| 1 | 0:00–0:15 | **Setup.** "This wallet was made with Face ID. No seed phrase. Its agent has an allowance: 50 dollars a day, written on-chain." | Home: balance and tokens. |
| 2 | 0:15–0:40 | **Overnight DCA + morning brief.** Open Ask Lune. "I didn't ask for this today. Last night I told it to buy a little SOL every day and to brief me at eight." | The 8:00 brief is in the chat under the rule's name: the portfolio, the buy the DCA rule made in the night, what is left of today's allowance. |
| 3 | 0:40–1:05 | **Market explainer.** *"Why did SOL move today?"* | Price chart, buy and sell flows, news with sources. A short answer, no advice. |
| 4 | 1:05–1:20 | **AI buy inside the cap.** *"Buy 10 dollars of SOL."* "No Face ID: it is inside the allowance." | Receipt: 10 tUSD sold, tSOL bought, 0.01 fee. Signed by the agent's key. |
| 5 | 1:20–1:35 | **AI sell.** *"Sell half of my SOL."* "It sells on its own too. On-chain, what it sells can only go into the swap." | Receipt: tSOL → tUSD. Nothing comes out of the allowance. |
| 6 | 1:35–2:00 | **Pay Nika.** Laptop, one frame: select Nika's address in a chat page → Lune suggests the name "Nika" → Touch ID → saved. Phone: *"Send Nika 20."* | Paid at once, 20 tUSD to Nika. The agent pays saved contacts only. |
| 7 | 2:00–2:25 | **Over the cap.** *"Buy 100 dollars of SOL."* "Over the limit, so now it has to ask me." Tap the card → Face ID. | Card "Needs your Face ID" → the simulated result (−100 tUSD, + tSOL, fee) → Face ID → done. |
| 8 | 2:25–2:55 | **The proof.** "What if someone steals the agent's key? We did." Run the script; open the link it prints. | Terminal: the whole balance to an attacker → "Blocked by the chain" (the daily limit), then the tSOL → blocked again. Explorer: the failed transaction, Swig error 3006. Activity in the app: both attempts, blocked. |
| 9 | 2:55–3:00 | **Close.** "Lune. The wallet you can safely hand to an AI." | |

- **If something stalls:** don't wait for it. The deck's slide 3 has the same screens; for step 8 the refused transaction from
  our own run is in `README.md` and behind the QR on slide 4 (`4GT434P8…`, tSOL to the attacker, error 3006).
- **Say it right:** "test SOL", never "real SOL" (§6b). The daily limit and where sells go are the chain's; "saved contacts only" is our server's.

Covers: **Solana bounty** (explains market moves, steps 2–3; transactions with approval, step 7), **Agentic Consumer** (steps 2–6:
real tasks end to end, most with nobody asked), **Web3/Fintech** (live on-chain flows on test money), **Cybersecurity** (step 8:
the agent's key attacked, the chain refuses, public proof).

---

## 5. Architecture

```
 iPhone                          Laptop                       Our server (Next.js on Vercel)          Solana devnet
┌────────────────────┐   ┌──────────────────────┐   ┌──────────────────────────────────┐   ┌────────────────────┐
│ PWA (Safari/Home)  │   │ Browser extension    │   │ /api/agent     agent + tools     │   │ Smart account      │
│  - wallet, chat    │──▶│  = the wallet        │──▶│ /api/approvals prepare → submit  │──▶│ (Swig)             │
│  - approvals with  │   │  - device key in a   │   │ /api/contacts  /api/pairing      │   │  owners: device key│
│    passkey (FaceID)│   │    password vault    │   │ Keys held server-side:           │   │   + phone passkeys │
│                    │   │  - side-panel chat   │   │  - AI key per wallet (LIMITED)   │   │  AI role: daily cap│
│ (Siri: cut, see §8)│   │  - select-to-save    │   │  - fee payer (only SOL for gas)  │   │    (on-chain)      │
└────────────────────┘   └──────────────────────┘   │ Supabase: users, contacts,       │   │ tUSD (devnet mint) │
                                                    │  approvals, automations, chats   │   └────────────────────┘
 Market data (mainnet, READ-ONLY): Jupiter price,   │ Vercel Cron: automation rules,   │   Solana mainnet (read)
 token stats, news feeds, keyless web search    ──▶ │  morning brief                   │   + Jupiter (swaps, §6b)
 (no attack page: cut Nov 28, §11)                  └──────────────────────────────────┘
```

**Keys (decided Nov 27):** owner signing always happens on the client; the server holds only the limited AI key and the fee
payer. The **extension is the wallet**: a password-protected vault holding an ed25519 **device key** — the account's first
owner. The **phone** joins by QR ("Add to phone", §9) with a **passkey** (secp256r1) that becomes a second owner.
(Or the other way round: a wallet made on the phone has the passkey as its first owner and the extension joins with a code, §9–10.)
Every owner action is **prepare (server builds) → sign (client) → submit (server sends)**; the server never sees an owner key.

### The flows
1. **Instant pay** (saved contact, within allowance): chat → agent calls `pay(contact, amount)` → server checks the recipient
   is a confirmed contact → tx signed by **AI key** + **fee payer** → on-chain program checks the cap → confirmed → reply with tx link.
2. **Approval** (not a saved contact / over the cap): the server's contact check or the simulation with the AI key says no →
   server creates an `approvals` row →
   extension notifies / PWA shows via realtime → an owner signs (device key in the extension or passkey on the phone) → sent.
   Whichever device approves first wins.
3. **Save contact**: extension highlight or PWA paste → lookalike check → an owner device **confirms with a signature** (device
   key or passkey — proof of owner intent, **no transaction**) → contact active (name, address, source URL, timestamp).
   The agent has no tool or endpoint that writes contacts.
4. **Explain a market move**: `get_price_history` + `get_onchain_flows` + `web_search` → model writes a short answer + cites
   sources → chat shows a sparkline + source links.
5. **Swap**: `swap(sell, buy, amount)` → the server prices the trade (Jupiter) and carries it out in the same call: if the AI
   may make it alone, the AI key executes and the receipt shows what was traded; otherwise approval screen with the simulated
   balance changes → owner signs → execute. No quote step and no id in between (`quote_swap` only answers "how much would I get").
6. **Automation run** (Vercel Cron, every few minutes): due rules (DCA / price trigger / recurring pay) → same `pay`/`swap` path
   signed by the **AI key** → on-chain limit is the hard cap → result goes into the next brief + activity feed.
7. **Stolen agent key** (the security proof; the `/news/evil` attack page was cut, §11): `compromised-agent.ts` takes a wallet's
   AI key, skips every server rule and sends the whole balance to an attacker with `skipPreflight: true` → it is over the daily
   cap, so the **failed tx lands on-chain**; then every other token the wallet holds → `3006` (the key may hand those to the bank
   only). Explorer links are printed and the attempts show as blocked in Activity. Needs wallet balance > daily cap (the script
   tops it up otherwise). A payment the agent itself asks for, to a non-contact and above the whole daily limit, is sent to fail
   the same way on devnet (`payAsAgent`).
   *(We deliberately do NOT rely on prompt defenses — the cap holds even if the AI and the server are both fooled.)*
8. *(Cut)* **Book a table** at the demo merchant: not built.

---

## 6. Blockchain design (the part to de-risk first)

### Concepts in one paragraph
A **smart account** is a wallet controlled by a program (already deployed by Swig/Squads — we deploy nothing). It has its own
address (a PDA — no private key) which holds the money. Our keys are **signers/roles** on it. **Classic beginner bug: sending
funds to the signer address instead of the smart-account vault address.** USDC lives in a token account (ATA) per owner+mint;
create it if missing (≈0.002 SOL refundable rent). Fees are tiny; our **fee payer** covers them so users never need SOL.

### Roles
| Role | Key location | Permissions |
|---|---|---|
| Owner — device | ed25519 key in the extension's password vault (role 0, permanent) | Everything: allowance, signers, any transfer |
| Owner — phone | Passkey (secp256r1), added by QR pairing | Same as the device key — every owner action is one instruction = one Face ID prompt |
| AI | Server keypair (ed25519), one per wallet, sealed with `AI_KEY_ENCRYPTION_KEY` | On-chain: token program only · tUSD: ≤ X per day, to anyone · tSOL, tBTC, tETH: into the bank's token account and nowhere else (that is how it sells, §6b) · any other token: nothing. Server rules: pays saved contacts only |
| Fee payer | Server keypair | Pays fees/rent. Not a signer on the account — cannot move user funds |

### Decision: **Swig** · daily cap on-chain · contacts off-chain (Nov 27)
Swig passed the spike, so the Squads fallback is not needed. Owner decision after the spike: the **daily spend cap stays
on-chain** — the guarantee we pitch is *"the most the AI can ever move is your daily limit."* The **recipient allowlist is
server-enforced** ("the AI only pays saved contacts"; contacts live in the DB). We don't claim to be hack-proof.
(Swig can enforce recipients on-chain too — the first spike run proved it — but every contact edit then needs a
two-instruction transaction that a passkey can't sign. Not worth the complexity now; roadmap.)
**Nov 28: the AI may sell.** Owner decision: "worst case you get exited, which is better than sending money to an attacker."
So the AI role names the tokens it may sell, each with the one place it can go: the bank (§6b, "AI permissions").

`bun run spike` (`packages/core/scripts/spike.ts`, runs on the core functions) proves on devnet, with explorer links:
AI pays any address inside the cap ✅ · AI over the cap **refused on-chain** (lands as a failed tx with `skipPreflight`) ·
a stolen AI key can't get past the cap (split transfers, burn, delegate, take over the token account, raise its own
allowance, add a key — all refused) · ed25519 **and** secp256r1 owners on one account · a WebAuthn-shaped passkey
assertion approves the over-cap payment, changes the cap and adds an owner. SDK: `@swig-wallet/classic` 3.0.0 (web3.js v1).

**Two addresses per wallet:** `account` (Swig config: roles + limits, holds nothing) and `vault` (PDA that owns the
token accounts — **the deposit address**).

**AI role** (enforced by the Swig program): `Program(SPL Token)` + `TokenRecurringLimit(tUSD, perPeriod, window)` +
`TokenDestinationLimit(mint, the bank's token account, any amount)` for each token it may sell: tSOL, tBTC, tETH.

| Guarantee | Enforced |
|---|---|
| AI may only call the token program, only for tokens its role names | on-chain |
| Total AI spend of tUSD per period (window counted in slots, ≈216k/day) | on-chain |
| A token the AI may sell leaves the vault for the bank's token account only: no other address, no burn | on-chain |
| AI can't change roles, raise its cap, add keys or delegate | on-chain |
| AI only pays saved contacts · contacts change only with an owner's signature | server |
| `per_tx_limit`, lookalike / first-time-recipient warnings | server |

**What that means, honestly (Q&A):**
- Inside the cap the AI key can send tUSD to **any** address (or burn). A stolen AI key or a compromised server costs at most
  one daily cap per day until the owner lowers the limit or removes the AI key — never the wallet. (Removing it is the
  chain layer's `remove_signer`; no API route or button asks for it yet. Lowering the limit is in both apps.)
- tSOL, tBTC and tETH the AI key can hand to the bank, any amount, and to nobody else. A swap pays for them in the same
  transaction; a thief with the key could also hand them over for nothing. He gains nothing by it: the tokens are then with
  Lune's bank, which can pay them back. So the honest worst case is "your daily limit to a thief, your SOL/BTC/ETH parked at
  Lune", not a drained wallet. (Not built: the bank noticing a deposit it did not pay for and settling it.)
- Every owner action is **one** Swig instruction, so the device key **and** a passkey can sign all of them — including
  changing the cap (proven with a passkey-signed transaction).
- Changing the cap starts a fresh spending window (Swig rejects a partly spent limit when a role is rewritten, so the role is replaced whole).
- Role 0 (the first device key) can't be removed or rotated. Recovery = add another owner while you still have one.
- A device-key challenge is a transaction message → valid ≈1 min (blockhash); a passkey challenge ≈13 min (2000 slots).
  Call "prepare" when the user taps Approve, not when the approval is created.
- Passkey transactions hand the Swig program the browser's clientDataJSON **byte for byte** (its auth kind 2, built by
  hand in `owner.ts` — the SDK only builds kind 1, where the program rebuilds the JSON from `type, challenge, origin,
  crossOrigin` and fails with 3026 as soon as a browser adds a key, which Chrome does at random). Any extra keys and any
  key order are fine. The largest owner transaction is now the first allowance (it creates the AI role, three sell tokens
  included): 950 bytes + clientDataJSON, 1202 of 1232 with Chrome's key on a 30-character origin. It fits while the app's
  origin is at most 60 characters; a fourth sell token (80 bytes) never does. A payment that opens a token account: 1105.
  Proven on devnet with a software authenticator that adds Chrome's key (`spike`, `api-smoke`); iOS Safari still to be tried.
- Over-cap shows on the explorer as the built-in `InsufficientFunds`; `describeFailure` maps it to `limit_exceeded`.

### Chain functions (`@lune/core/solana`) — everything else is normal web dev
- `chainContext()` → `{ connection, feePayer, network }` from env · `sealKeypair` / `openKeypair` for per-wallet AI keys
- `createSmartAccount(ctx, owner)` → `{ account, vault, signature }` — only the fee payer signs
- `buildOwnerAction(ctx, { account, owner, action })` → challenge · `submitOwnerAction(ctx, request, challenge, proof)` → outcome.
  Actions: `set_allowance` (creates the AI role or changes the cap; rewrites the list of tokens the AI may sell) · `add_owner` · `remove_signer` · `transfer` · `swap`
- `simulateTransfer` / `simulateSwap(ctx, account, signer, …)` → balance deltas, or refused with `limit_exceeded`
- `transferToken(ctx, { account, aiKey, mint, to, amount, skipPreflight? })` — AI-signed; creates the recipient ATA, fee payer pays.
  The chain accepts any recipient: the caller checks "saved contact" first
- `swapTokens(ctx, { account, aiKey, sellMint, sold, buyMint, bought, fee, treasury })` — AI-signed swap against the bank, one
  transaction (§6b) · `ensureTokenAccount(ctx, holder, mint)` — opens a token account, fee payer pays
- `getAllowance` (remaining + reset time, from chain) · `canSell` (may the AI key hand this token to the bank: its role, from chain) · `getSigners` · `getBalances` / `getBalance` · `getHistory` (refused txs included) · `sendTokens` (bank → vault)

### Tooling
- **RPC:** Helius free tier (public devnet RPC is rate-limited and flaky). Websocket for confirmations.
- **SDK:** `@swig-wallet/classic` 3.0.0 on `@solana/web3.js` v1 + `@solana/spl-token`. Notes: `~/.claude/notes/hackdays2026/swig-sdk.md`.
- **USDC devnet:** Circle faucet (faucet.circle.com). **SOL devnet:** faucet.solana.com only (public RPC airdrop is closed — returns 410). Bank wallet `.keys/bank.json` tops up demo users + fee payer.
- **Explorer:** explorer.solana.com `?cluster=devnet` or Solscan devnet — link every tx in UI.
- **Lookalike detection** (off-chain): new address shares first/last 4–6 chars with a contact or history entry but isn't equal → red warning; flag addresses that sent us dust/zero-value transfers; warn on first-time recipients. (Balance is irrelevant.)

### 6b. Swaps — real tokens on devnet, at mainnet prices (built Nov 27)
Jupiter (Solana's swap aggregator) only routes on **mainnet**; there is nothing to swap against on devnet. So on devnet
**Lune's bank is the other side of every swap, at Jupiter's live mainnet price.** Both legs move on-chain; nothing is on paper.
- **Test tokens.** The bank (= the fee payer, `.keys/bank.json`) issues SPL mints that stand for mainnet tokens and have their
  decimals: tSOL, tBTC, tETH, tJUP, tBONK. `bun run bank` creates the mints (keys in `.keys/`, gitignored), the bank's stock and
  the treasury. `tokens.price_mint` = the mainnet mint a token is priced as (tSOL → SOL, tUSD → USDC). Tradable = on the wallet's
  network with a `price_mint`. **Any tradable token swaps for any other** (Nov 28: tSOL → tBTC as well as tUSD → tSOL), priced by
  Jupiter's route between the two mainnet tokens; same endpoints, same contracts.
- **One atomic transaction** (`swapTokens`, owner action `swap`): the bank sends what is bought to the vault (a plain transfer
  the fee payer signs), ONE Swig instruction carries one transfer: vault → bank, everything that is sold, and then the bank passes
  the fee on to the treasury (a plain transfer again, after the Swig instruction, so the bank need hold none of what is sold).
  (The fee used to leave the vault for the treasury; the AI's sell permission knows one destination, the bank.)
  All or nothing — a refused cap refuses the whole swap. The vault's account for a token it never held is opened just before, by
  the fee payer, so that the passkey transaction stays small (about 1075 of 1232 bytes with Chrome's extra clientDataJSON key).
- **Price.** Jupiter's mainnet quote for `sold − fee`. A quote is exact: the bank pays the quoted amount or the swap is refused.
  It is priced again when the AI carries it out and when an owner signs (at prepare and at submit) and refused when the market is
  more than 1% from it, either way — so there is no slippage setting (`minReceived` = the quote). A quote id is the quote plus the
  server's signature (HMAC), so its amounts and expiry cannot be touched up inside that 1%. Only the human flow (quote → review →
  sign, `POST /api/swap/quote` → `POST /api/swap`) carries a quote id, and only code carries it. The agent's swap has none: it
  names two tokens and an amount (of the token sold, of the token bought — which then arrives to the unit — or in US dollars)
  and the trade is priced when it is made.
- **Lune fee — the revenue line.** `LUNE_FEE_BPS` (default 10 = 0.1%) of what is sold, in that token, passed on to the treasury by the bank inside
  the same transaction (`LUNE_TREASURY_ADDRESS`; on devnet the wallet of `.keys/treasury.json`). Shown wherever a swap is: quote
  (`fee`, `feeBps`), approval payload (`fee`), every simulation (`fees: { network: "sponsored", lune }`), `transactions.fee_amount`.
- **Who may swap** (`apps/web/src/server/trading.ts`; what a swap is and costs: `swaps.ts`):

  | Who | How |
  |---|---|
  | The owner (Swap button, `POST /api/swap/quote` → `POST /api/swap`) | An approval signed with the device key or passkey. Not limited by the AI's allowance and not counted against it |
  | The AI sells tUSD (a buy) | The AI key alone, inside the on-chain daily allowance (fee included). Over it: the owner is asked (chat) or the run is skipped (rule) |
  | The AI sells tSOL, tBTC or tETH, for tUSD or for another token | The AI key alone, any amount, from the chat and from rules (take-profit, stop-loss). Nothing comes out of the allowance |
  | The AI sells any other token (tJUP, tBONK) | An owner approval ("selling tJUP takes your signature"), from the chat and from rules alike. The AI key cannot move it |

  **Decision — AI permissions (Nov 28, replaces "the AI never sells"):** the AI sells without a Face ID, and on-chain the worst a
  stolen key can do with what it may sell is hand it to the bank. A cap per token (`TokenRecurringLimit`) would not do: inside
  it the key can *transfer* the token anywhere. Swig's `TokenDestinationLimit(mint, token account, amount)` with no general limit
  for that mint does: spiked on devnet with the AI key — to the bank ✅ · to another address `3006` · bank + another address in one
  instruction `3006` · burn `3006` · naming a delegate, handing over or closing the vault's token account: refused (`43`, `3006`).
  The role gets one such action per sellable token, destination = the bank's token account,
  amount = u64 max (the limit is there for *where*, not *how much*).
  - **Three tokens, not all five.** Each action is 80 bytes of the one instruction that writes the role, and a passkey's
    instruction has room for three (§6). So: SOL, BTC, ETH (`AI_SELLS` in `swaps.ts`, by price mint). tJUP and tBONK stay
    "the AI key cannot move it at all" (`3006`). More tokens would need a second role = a second Face ID at onboarding.
  - **Written with the allowance.** `set_allowance` (onboarding and every change of the limit, one owner instruction) writes the
    whole list. A wallet whose AI role is older than this cannot sell on its own until its owner next changes the limit:
    until then the server sees that on-chain (`canSell`) and asks the owner, as before.
  - **The policy asks the chain, not a list:** tUSD → the remaining allowance (`getAllowance`); any other token → `canSell`.
  - Shown in the smoke test and the stolen-key demo (`compromised-agent.ts`): the stolen key's transfer of tSOL to an
    attacker lands on-chain as a failed transaction, `3006`.
- **Honest label.** Real SPL tokens in the vault, visible in the explorer — but *test* tokens: "Lune test SOL" (tSOL), routes read
  "Jupiter via … · mainnet price, devnet tokens". Never call them SOL. The `paper` flag is gone from contracts, server and UIs.
  Earlier paper positions were reset (local smoke wallets only); their history rows were converted.
- **SOL cost:** token setup 0.03 once · a swap 0.00001 (two signatures) + 0.002 rent the first time a vault holds a token ·
  the full API smoke 0.034 (mostly rent for the wallets it creates).
- **Mainnet = a config swap, not a rewrite (the production story — don't build).** Contracts, quotes, approvals, fee display and the
  AI rules stay. What changes: (1) `tokens`: real mints, no `price_mint`; (2) settlement: the Swig instruction wraps Jupiter's own
  swap instructions (`/swap/v1/swap-instructions`) instead of the two transfers, with `platformFeeBps = LUNE_FEE_BPS` on the quote
  and `feeAccount` = the treasury's token account — Jupiter collects our fee inside the route (it keeps a cut of platform fees:
  check the current terms); (3) the AI role gets `Program(Jupiter)` next to the token program — the USDC `TokenRecurringLimit` still
  caps what leaves; the AI's sales have no bank to be bound to there (a route pays into pools), so they go back to an owner
  signature or through an escrow program of ours — not designed; (4) exact quotes become real slippage (`slippageBps` on the quote request, `minReceived` below the quote);
  (5) v0 transactions with lookup tables for route size — the passkey path is the tight one. Not spiked: Jupiter routes through Swig
  (CPI depth, size).

### Production notes (Q&A only — don't build)
- Lazy account creation: compute address at signup, create on-chain only after first deposit ≥ $5; recover rent via small fee → fake signups cost $0.
- Recovery: every device is a signer; social recovery with timelock = roadmap. On-chain recipient allowlist (Swig destination limits, tested) = roadmap.
- Never write our own custody program — build on audited infra (confirm Swig audit status before claiming it).

---

## 7. AI agent

- **Model:** OpenRouter, `AI_MODEL` + `AI_PROVIDERS` fallback order (`packages/core/src/ai.ts`). Dev: Qwen 3.8 27B. Before demo
  day, compare against a stronger model (Claude Sonnet) on the demo script and keep whichever is most reliable.
- **Interface:** in-app chat only (PWA + extension side panel), streamed, typed or as a voice message (Whisper). Runtime =
  `packages/agent` (loop, tools, widgets, event stream; routes `/api/agent/**`) — its widget/event types are authoritative; `agent.ts` in the contracts was the first draft.
  Replies are short text + widgets (price chart, sources, simulated balance changes, approval request, tx result).
- **Chain access:** the agent's `pay` = recipient must be a confirmed contact (server rule) → `simulateTransfer` with the AI key →
  ok: `transferToken`; not a contact or over the cap: create an `approvals` row. Approvals are created by the server from those
  two checks, never by the model's judgement. The agent has no tool that adds or changes contacts.

### Capability ladder (what the AI can do)
| Level | AI does | Risk | Build |
|---|---|---|---|
| 1. Understands | Reads + explains: market moves, portfolio changes, token safety | none | **yes** |
| 2. Explains before you sign | Plain-language + **simulated** balance changes for every tx | none | **yes** |
| 3. Acts with approval | Send, swap (stake later) — owner Face ID | capped by you | **yes** |
| 4. Acts alone within allowance | DCA, price triggers, recurring payments (cron) | capped by the chain | **yes — one rule type minimum** |
| 5. Guardian | Morning brief, poisoning/dust alerts, unknown-token warnings, big-move alerts | none | brief **yes** (built), alerts not built |

Level 4 is the differentiator: only safe *because* of the on-chain allowance.

### Tools
- **Wallet:** `get_balance()` · `get_portfolio()` (holdings + 24h/7d change in $) · `get_history(range)` · `list_contacts()`
- **Market (mainnet, read-only):** `get_price(token)` · `get_price_history(token, range)` · `get_onchain_flows(token)` (DEX buy
  vs sell volume from Jupiter's token stats, DexScreener as fallback) · `get_news(topic?)` (crypto news feeds) · `web_search(query)` ·
  `read_webpage(url)` (both through Jina's reader; search = DuckDuckGo, then Bing)
- **Safety:** `explain_transaction(request?)` (the conversation's latest approval request, or one by its number in the list the
  prompt shows → what it does, simulated balance deltas, warnings) · `check_token(mint)`
  (mint/freeze authority, holder concentration, liquidity → plain-language risk)
- **Act:** `pay(contact | address, amount, memo)` · `swap(sell, buy, amount, amount_in: sell | buy | usd)` — each executes with
  the AI key when the AI may do it alone, else returns an approval · `quote_swap(same)` reads a price and trades nothing
- **Automate:** `create_rule(kind: dca | price_trigger | recurring_pay | brief, params)` · `list_rules()` · `pause_rule(name)` — creating a rule
  needs owner approval once; runs afterwards use the AI key inside the allowance
- **No ids through the model (Nov 28).** In production the model copied a 250-character signed quote id into `swap` with one
  character wrong, three times running. Since then no tool takes anything the model would have to copy letter by letter: tokens,
  contacts and rules go by name, amounts are numbers, an approval is "the latest" or its number in the conversation, and tool
  results carry no ids or signatures (the cards do). The one string a model still has to copy is a new recipient's address: `pay`
  accepts it only if it stands in the conversation exactly as written (or belongs to a saved contact), so a mangled copy is
  turned back instead of becoming an approval for another wallet. Covered by `packages/agent/src/tools/rules.test.ts`.
- *(cut, not built)* `search_restaurants` · `book_restaurant` → demo merchant

### Rules for the model (system prompt)
- **Explain, don't advise.** Market answers state what happened and why, with sources; no "you should buy". One-line disclaimer in UI, not in speech.
- Every number comes from a tool call — never from memory. Cite sources for market claims.
- Amounts in USDC/tUSD; resolve contact names fuzzily, ask when ambiguous; never invent contacts or addresses.
- Keep replies short; detail goes into widgets. (The hard "≤2 sentences" rule was for Siri — cut, §8.)
- Language follows the user (English or **Georgian**).
- No keyword commands — natural language only.

### Data sources
| Need | Source |
|---|---|
| Prices + history | Jupiter (mainnet: price, token search, charts) — history fallback CoinGecko |
| On-chain flows | Jupiter token stats (DEX buy/sell volume, traders, liquidity) — fallback DexScreener |
| News / context | RSS feeds of crypto outlets (`get_news`) + keyless web search and page reading through Jina's reader |
| Tx simulation | `simulateTransaction` with account snapshots → pre/post token balances |
| Swaps | Jupiter Swap API (mainnet) — see §6b |

## 8. Siri Shortcut ("Lune") — CUT (deferred Nov 27, out of the hackathon build)

**Cut: in-app chat only (PWA + extension side panel); voice = voice messages in the chat.** Kept below as the roadmap design;
don't build, don't demo, and say "roadmap" if asked.

Built once on iPhone, shared as an iCloud link; PWA button **"Add Siri support"** copies the user's API token to clipboard then opens the link.
Actions:
1. *Dictate Text*
2. *Text* = token (filled by **import question** "Paste your Lune key")
3. *Get Contents of URL* → POST `/api/agent` JSON `{ text, token }`
4. *Speak Text* ← `say`
5. *If* `approvalUrl` has value → *Open URLs*

Notes: name it **"Lune"** ("Hey Siri, Lune" → then speak). Best demo: assign to **Action Button** (iPhone 15 Pro+) or **Back Tap**.
Links open in **Safari**, not the PWA — passkeys work there. Token only grants AI-allowance power (capped on-chain).
Noisy hall fallback: **Type to Siri** (Accessibility) + PWA chat box. Rename/changes = users re-add → finalize response format first.

## 9. Browser extension (WXT, Chrome/Arc)

**The extension is a full wallet**, not a remote control. It holds the owner **device key** (ed25519) in a password-protected
vault — `create(password)` · `unlock(password)` · `lock()` · `getPublicKey()` · `signMessage(bytes)` — and signs owner actions itself.
- Onboarding: create vault → server creates the smart account with the device key as owner (fee payer pays, no signature needed)
  → first approval = set the AI allowance.
- Select-to-save (as built): select an address on any page → a chip beside it → save card with an **AI-suggested name** read from
  the text around it (`POST /api/contacts/suggest-name`; the address is never sent, the name must stand on the page) → lookalike
  check → confirm in an extension-origin frame with the password or **Touch ID** (WebAuthn PRF opens the same vault key) —
  a device-key signature over `lune:confirm:<approval id>`, no transaction → saved as a contact the AI may pay.
  The context menu ("Save address to Lune…") opens the same card.
- Popup / side panel: balance, recent tx, chat with the agent, pending approvals (approve in place).
- Notifications for new approval requests (Realtime Broadcast or polling from the service worker).
- Signing = `signMessage(base64-decoded challenge.message)` — the bytes are a serialized transaction message built by the server.
  v1 signs what the server built; decoding + showing it in the extension before signing = hardening if time.
- **"Add to phone"** (pairing): unlocked extension → `POST /api/pairing` → QR `${NEXT_PUBLIC_APP_URL}/pair/<one-time code>` →
  phone opens it, creates a passkey, claims the code → extension shows "Add iPhone?" → device key signs the `add_signer`
  approval (on-chain: passkey becomes an owner) → phone gets its session. Code is single-use, hashed, short-lived.
- **"I already have Lune"** (join, started on the NEW device): it makes its own key → `POST /api/join` (device key + signed
  login challenge, or a new passkey) → shows an 8-character code and a QR `/link/<code>` → any device that owns the wallet
  (extension or phone) types or scans it, sees the new device's name, key and time under "approve only if you started this
  yourself" → signs the same `add_signer` approval (`payload.requestedByNewDevice`) → the new device sees whose wallet took
  it, then gets its session. Code: single-use, 10 min, rate-limited. One key belongs to one wallet. Accepting with
  `{ signer }` returns the approval already prepared for that key (no second round trip before signing). The new device
  can take its request back (`POST /api/join/cancel`: "Cancel" / "Not my wallet"), which also rejects the approval.
  Same table and code path as pairing (`pairing_codes`, `server/pairing.ts`); contracts in `contracts/pairing.ts`.

## 10. PWA (Next.js, iOS-first)

Screens: Pair (`/pair/<code>` → create passkey) · Link (`/link`, `/link/<code>`: let in a device that asked to join, §9; signs
in with the passkey first if needed, since a scanned QR opens Safari, not the installed app) ·
Home (balance in $, recent activity) · Contacts (add/paste, lookalike warnings) ·
AI allowance (view + change, Face ID) · Chat (same agent) · Approval page `/approve/[id]` (big amount,
recipient, Face ID button). A passkey can sign every owner action. Phone-first onboarding (passkey as the *first* owner)
runs end to end; its registration challenge is used up only when the wallet is saved, so a failed attempt is retried with the same passkey.
"I already have Lune" on the welcome screen: sign in with the passkey (a synced passkey works in any browser that has it, via
`/api/auth/passkey`), or, without it, "Link this device": a new passkey + join code (§9).
iOS notes: add-to-home-screen prompt; web push works only when installed (iOS 16.4+) and is flaky → approval page also
updates live via Realtime Broadcast (polling fallback). No contact picker on iOS (Shortcut can access contacts — roadmap).

## 11. Attack page + demo merchant — both CUT

- **`/news/evil`: cut Nov 28, never built** (owner: "it's just not going to work"). The plan was a news article with a hidden
  prompt injection that the AI reads and obeys; in our tests the model refused an obvious injection, so the demo would have hung
  on fooling it on stage. The security proof is the **stolen agent key** instead: `compromised-agent.ts`
  skips the model and the server altogether and attacks with the key itself; the chain refuses, with explorer links (§4 step 8,
  §5 flow 7, §6b). It is the stronger claim too: it holds whatever the model or our server does. The agent still has no
  prompt-level injection defence, on purpose (§5).
- **`/merchant`: cut, not built.** The seed still has the demo merchant's rows (Supra House); nothing reads them.

## 11a. Automations + briefs

- **Rule kinds:** `dca` (buy $X of token every period) · `price_trigger` (buy/sell $X when price crosses Y) · `recurring_pay` (pay contact $X every period) · `brief` (the AI writes a brief into the chat every day at HH:MM on the user's clock).
- **Runner (built):** `GET /api/cron/automations` with `Authorization: Bearer $CRON_SECRET` (schedule in `apps/web/vercel.json`, every
  15 min = the Hobby floor; Pro can go to every minute; any other pinger works too) → `runDueRules()` → the same pay / swap path
  with the AI key. Unattended: inside the on-chain allowance and to saved contacts only — what it may not do is a `skipped` run.
  A rule's sale of tSOL, tBTC or tETH is made by the AI key like a buy: take-profit and stop-loss fire with nobody there (§6b).
  The sale of any other token it asks for: the run is skipped and the approval waits for the owner. One run per `(rule_id, period)`: the run row is written first, and the transaction's idempotency key is `rule:<id>:<period>`.
  Missed slots are not made up for. A price rule triggers once, then ends.
- **Morning brief = a rule (built), not a screen:** "brief me every morning at 8" → `create_rule` kind `brief` → the usual one-time owner
  confirmation → "Morning brief · every day at 8:00". First due the next time the user's clock (`users.timezone`) reads that hour
  (`server/schedule.ts`). When it fires, the runner puts a message *from the rule* into the user's one conversation
  (`sendRuleMessage`, idempotent on `rule:<id>:<period>`; event `user_message` with `rule` = the rule's name: the chat shows that
  name where a user's message would stand, never what the agent was told)
  and the cron route keeps the conversation driven (`keepDriving`): the agent answers with a normal assistant turn plus widgets
  (portfolio, price chart, news), which the user finds the next time they open Ask Lune. The message carries the facts from real wallet
  state (`server/brief.ts`: balance, holdings at market prices with their 24h change, rule runs, AI spend, allowance left, waiting
  approvals, blocked attempts), so the numbers are not the model's. If the user has a run going, that run takes the message at its next
  safe point (mid-run injection); the driver lease keeps a second run from starting. The rule's run row says the agent was asked, not
  that it answered. A resumed brief waits for its hour. **A brief run only reads:** a run with a rule's message in it gets no acting
  tools (pay, swap, create/pause rule are neither offered to the model nor callable: `toolsFor` in the agent's transcript.ts) and takes
  no further messages, so what the user writes meanwhile is answered by the next run. **The user's clock:** both apps send
  `X-Lune-Timezone` (their `Intl` zone) with every request; whenever a session opens (onboarding, sign-in, a device joining) the server
  keeps it in `users.timezone` if it is an IANA zone that both the runtime and Postgres know (Asia/Tbilisi stays the fallback).
  No Home card, no `/api/briefs` endpoint, no `Brief` contract.
- **Guardian (not built):** scan incoming transfers for dust/poisoning + unknown tokens → push alert.
- **Schema:** `automation_rules` + `automation_runs` exist (migration `automations`; one run per `(rule_id, period_key)`). A rule is created when an
  owner confirms a `create_rule` approval (signature, no transaction). API: `GET /api/rules`, `GET /api/rules/runs`, `POST /api/rules/:id/pause|resume`.
  The agent asks for a rule through its wallet (`requestRule` → `create_rule` approval); it can list and pause rules, never start one.
  A brief is stored where it is read: in the conversation's event log.

---

## 11b. Visual language (draft — pick on `design/lune-brand.html`)

- **Name:** Lune (French for moon). Wordmark: lowercase italic *lune.*
- **Accent:** pastel / dark pastel blue — candidates Pastel `#A3C2EA`, Lune blue `#7FA3D7`, Deep pastel `#5F82B8`. Night ground `#0D1626` → dusk `#1D2E4A`; neutrals blue-biased, never pure grey.
- **Type:** Instrument Serif (display, amounts, wordmark) · Geist (UI) · Geist Mono (addresses, tx hashes, limits).
- **Icon: Orbit** (moon + agent orbiting it), Lune blue `#8AAEE0` on night gradient. Files in `design/icons/` (SVG: app, app-day, rounded, mark w/ currentColor; PNG 16–1024). Regenerate: `bun run icons`.
- Tokens become Tailwind v4 `@theme` variables in `apps/web` once picked.

## 12. Stack

| Concern | Choice |
|---|---|
| Monorepo | Bun workspaces |
| Web (PWA + API) | Next.js 16 (App Router) + Tailwind v4 + **TanStack React Query** (query-key factory per domain: balance, contacts, approvals, activity), deployed on Vercel (HTTPS required for passkeys) |
| Extension UI | React + Tailwind + React Query (same query factories as web, via shared package) |
| ORM | Drizzle (SQL-first: `supabase/migrations` is truth → `bun run db:pull` introspects into typed schema; never drizzle push/generate). `postgres` driver, `prepare:false` for Supabase pooler |
| DB + realtime | Supabase (Postgres + Realtime Broadcast); local via Supabase CLI in Docker, hosted for phone/demo |
| AI | OpenRouter (`AI_MODEL` + `AI_PROVIDERS` fallbacks; Qwen 3.8 27B in production), tool use; Whisper for voice messages; a fast model for select-to-save names |
| Market data | Jupiter (prices, token stats, charts, swap quotes), DexScreener + CoinGecko fallbacks, news RSS feeds, web search via Jina's reader (§7) |
| Scheduling | Vercel Schedules (automation rules every 15 min; the daily brief is one of them) |
| Demo money | Own SPL test tokens, **tUSD** (6 decimals) + tSOL, tBTC, tETH, tJUP, tBONK (§6b), mint keys in `.keys/`, issued by `bun run bank` |
| Chain | Solana devnet, Helius RPC, **Swig** (`@swig-wallet/classic` 3.0.0), tUSD |
| Owner keys | Extension: ed25519 device key in a password vault. Phone: passkey (WebAuthn, SimpleWebAuthn helpers) — rpId = our domain. One key per device; more devices by QR pairing or join code (§9) |
| Server keys | `FEE_PAYER_SECRET_KEY` (pays fees/rent) · `AI_KEY_ENCRYPTION_KEY` (seals per-wallet AI keys in `wallet_signers.secret_ciphertext`) · `SOLANA_NETWORK` |
| Extension | WXT (MV3) |
| Voice | Voice messages in the chat (recorded in the app, Whisper via OpenRouter). Siri: cut (§8) |

### Repo layout
Turborepo + Bun workspaces. Bun is the package manager AND runtime (`bun --bun` for next/wxt — system Node is too old).
One `.env` at the root (Next loads it via `loadEnvConfig` in next.config.ts; core scripts via `--env-file`).
```
hackdays2026/
  apps/web/              @lune/web — Next.js 16: PWA, /api/*, /approve, /pair, /link (+ static select-to-save test pages in public/test)
    src/app/api/**       thin route handlers: `route(handler)` + contract schema → one call into src/server (agent/ = agent package)
    src/server/          server-only logic: http (route wrapper, errors), session (`requireSession`), webauthn, onboarding, wallet,
                         activity, approvals (+ approval-effects), contacts, pairing (add a device + join), rate-limit, rules, schedule (when a rule is due), brief (what the agent is told when a brief rule fires), realtime ·
                         agent-wallet (the agent's `WalletProvider` for real; wired in api/agent/_lib.ts) → payments (what the AI key
                         may send, idempotent sends), swaps (what a swap is and costs) + trading (who may make one), send (the
                         owner's Send button), market (Jupiter prices + quotes), rule-runner (cron) ·
                         scripts/compromised-agent.ts (demo), scripts/agent-smoke.ts (the AI's side, run by api-smoke)
    vercel.json          the rule runner's schedule
  apps/extension/        @lune/extension — WXT (React) MV3 extension
  packages/core/         @lune/core — exports: ./contracts (zod API contracts, endpoint table in src/contracts/index.ts) ·
                         ./solana (chain layer, server only) · ./ai (model routing) · ./types (branded types)
    scripts/             check-env.ts, devnet-bank.ts, spike.ts (devnet spike = e2e test of ./solana; state in .keys/spike.json),
                         api-smoke.ts (`bun run api-smoke`: every API flow over HTTP against the running web app + devnet — software
                         passkey, the AI's pay/trade/rule path, the cron runner, pairing and join included; needs `CRON_SECRET`; `API_URL` picks the server)
  packages/agent/        @lune/agent — agent runtime: loop, tools, widgets, event stream, voice
  packages/db/           @lune/db — Drizzle client (`db`), introspected schema + relations, custom columns (bigint amounts, branded addresses, bytea);
                         scripts/pull.ts (`bun run db:pull`)
  packages/ui/           @lune/ui — theme tokens, chat + wallet components shared by web and extension
  design/                brand page, icons, pitch deck (`design/pitch/`, copy served from apps/web/public/pitch)
  turbo.json  tsconfig.base.json  .env (gitignored)  .keys/ (gitignored)  PLAN.md  README.md (judges-facing)
```
Schema change flow: `bun run db:migration <name>` → write the SQL → `supabase migration up --local` (no `db:reset` — others share
the local DB) → `bun run db:pull` → commit both. Unique timestamps; touch only the tables you need.
Root commands: `bun run db:pull` · `bun run dev` · `bun run build` · `bun run typecheck` · `bun run check-env` · `bun run bank [status]`

### Data model (Supabase)
Source of truth: `supabase/migrations/` — init (23 tables) · `agent_runtime` (agent events, run leases) · `owner_devices`
(`wallet_signers.label`, `approvals.owner_challenge` + `decided_by_signer_id`, pairing claim fields, enum values `swap` / `create_rule`) ·
`offchain_allowlist` (`contact_addresses.state` + `confirmed_by_signer_id`; drops `allowance_destinations`) · `automations` (`automation_rules`, `automation_runs`) ·
`paper_trading` (`transactions.paper_token_id` / `paper_amount`, mainnet paper tokens, `approvals.simulation` = the preview stored when the approval is created) ·
`approval_request_key` (`approvals.request_key` = `<run id>:<tool call id>`: a retried call gets its approval back) ·
`device_join` (`pairing_codes.device` = the key of a device that asked to join, `rejected_at`, `user_id` null until an owner accepts; `rate_limits`) ·
`device_join_cancel` (`pairing_codes.cancelled_at`: the new device took its request back; it reads "rejected" + `cancelled`, and its approval's `error` says so) ·
`real_swaps` (`tokens.price_mint` + `icon_url`, the devnet test tokens; `transactions.paper_*` → `bought_token_id` / `bought_amount`, + `fee_amount`: a swap row = sold leg, fee included, in `token_id` / `amount`).
- **Access:** server only (service role). RLS on, no policies; anon/authenticated have no table or function grants. No Supabase Auth — hashed bearer `sessions` (web / extension); login = device-key signature over a `lune:login:` challenge, or passkey.
- **Live updates:** Realtime **Broadcast** from the server to unguessable topics (`approval:<id>` event `status`, `user:<user id>` event `approval`); polling fallback. `postgres_changes` can't work with deny-all RLS.
- **Groups:** accounts (`users`, `passkeys`, `webauthn_challenges`, `sessions`, `pairing_codes`, `rate_limits`, `push_subscriptions`) ·
  wallet (`wallets`, `wallet_signers`, `allowances` [versioned]) ·
  contacts (`contacts`, `contact_addresses` [`state`: payable by the AI once an owner confirmed it]) · AI (`conversations`, `agent_runs`, `agent_messages`) · `approvals` ·
  money (`transactions`, `payment_requests`, `tokens`) · merchant (`merchants`, `merchant_slots`, `bookings`) · `events`.
- **Rules to remember:** remaining allowance comes from the chain, not from summing transactions · who the AI may pay =
  `contact_addresses.state = 'active'`, server-enforced like `per_tx_limit` · contact approvals never come from the agent ·
  idempotency = `transactions.idempotency_key` (`<run id>:<tool call id>`, or `rule:<id>:<period>`; the row is written before anything is sent) +
  `agent_runs.client_request_id` (client retry) + Siri duplicate guard · an approval asked from a chat keeps `agent_run_id`, and deciding it
  calls `publishApprovalUpdate` so its card updates ·
  SPL deposits land in the vault's ATA (`allowOwnerOffCurve`) · hosted DB: `supabase db push --include-seed`, reseed slots near demo day.

---

## 12a. Deploy (live Nov 28)

**https://lune.money** — Vercel project `lune` (team `stonechats-projects`, Pro; root `apps/web`; functions in **dub1**) + Supabase
project `lune` (`rdahsqhjnbryrcrcrwxp`, **eu-west-1**) + Solana devnet (same bank, tUSD mint and Helius RPC as local).

- **Redeploy** (Git is not connected; it uploads the working tree): `bun run typecheck`, `cd apps/web && bun run build`, then from the
  repo root `vercel deploy --prod --force --yes --scope stonechats-projects`. `--force` skips Vercel's build cache: with it, one
  deploy shipped the new pages with the previous build's CSS and every screen was blank. `.vercelignore` keeps `.env*` and `.keys`
  out of the upload — the CLI does not read `.gitignore`. Afterwards open the site in a browser, not only with `curl`.
- **Env**: production values live in Vercel and in the gitignored `.env.prod` (`bun --env-file=.env.prod <script>` runs a script
  against production). Change one with `vercel env add NAME --environment production --force`, then redeploy.
- **Database**: `supabase db push --linked` for new migrations. `DATABASE_URL` is the transaction pooler (port 6543), which is why
  `packages/db` sets `prepare: false` and `max_pipeline: 1`: the pooler never answers a pipelined query, and a request that sent one
  hung for 300 s.
- **Time limits**: functions 120 s by default, 300 s for the agent and cron routes (their own `maxDuration`); a database query 15 s,
  an RPC request 15 s.
- **Cron**: Vercel Schedules (`apps/web/vercel.json`), every 15 min → `GET /api/cron/automations` with `CRON_SECRET`.
- **DNS** (Cloudflare, DNS only; the name is registered at Namecheap): `@` A → `216.150.1.1` and `216.150.16.1`, `www` CNAME → `42919ec243216af3.vercel-dns-016.com` (`www` redirects to
  the apex). The first address, `lune.stonech.at`, redirects here; a passkey belongs to the address it was made on, so a wallet
  from there has to be created again.
- **Extension for production**: `cd apps/extension && WXT_APP_URL=https://lune.money bun run build` →
  `.output/chrome-mv3-lune.money` (Load unpacked); the local build stays in `.output/chrome-mv3`.

---

## 13. Parallel workstreams (separate Claude Code sessions)

Lock the **API contracts** (zod schemas in `packages/core`) first so streams don't block each other; UI builds against mocks.

| Stream | Owner | Depends on |
|---|---|---|
| **A. Chain core** — spike → `@lune/core/solana` ✅ · contracts ✅ · next: `/api` routes for wallet, approvals, contacts, pairing | Claude session 1 (you review closely) | nothing |
| **B. Agent runtime** — `packages/agent`, `/api/agent/**` | Claude session 2 | contracts; calls core through a stub interface until A's routes land |
| **C. PWA UI** — screens on mock data, passkey onboarding | you + Claude session 3 | contracts |
| **D. Market + safety tools** — prices, history, flows, web search, simulation/explain, token check | Claude session 4 | nothing (read-only, mainnet) — can start immediately |
| **E. Automations + brief** — rules, cron runner, brief, migration #2 | Claude session 2, Saturday | B, D |
| **F. Extension** (highlight → save only) | Claude session 3, Saturday evening | B (contacts API) |
| ~~G. Attack page~~: cut Nov 28 (§11), as is the Siri Shortcut (§8). In its place: the stolen-key proof (§4 step 8), README, pitch deck | you, Saturday | B |

---

## 14. Schedule

*The plan as written before the event. The Siri Shortcut (§8), the attack page and the merchant (§11) in it were cut.*

### Now → Fri 17:00 (before check-in)
- [ ] **Ask organizers** (email/Telegram) whether pre-event code/spikes are allowed. If unclear: only do accounts + research now, write code after 18:00.
- [ ] Accounts/keys: Helius, Anthropic API key, Supabase project, Vercel project + domain, Circle faucet, GitHub repo.
- [ ] Get devnet SOL + USDC into a "bank" wallet (faucets are rate-limited).
- [ ] Read Swig + Squads docs/examples; join their Discords.
- [ ] Check iPhone: iOS version, Action Button? Turn on Back Tap.

### Fri
| Time | Goal |
|---|---|
| 18:00–21:00 | Kickoff, team matching (stay solo or recruit 1 frontend/Solana person), **book mentor slots**, ask: prize split, multi-track allowed?, judging criteria, pre-built code? |
| 21:00–02:00 | **Spike** (`scripts/spike.ts`): create smart account → AI role (50 tUSD/day cap) → 10 inside the cap ✅, 100 over the cap ❌ (lands on-chain), passkey owner approves it ✅ — done, §6. In parallel: repo scaffold, contracts, PWA shell, Supabase schema, deploy to Vercel. |

### Sat
| Time | Goal |
|---|---|
| 10:00–15:00 | `packages/core` done; passkey onboarding creates real smart account; agent `/api/agent` with pay/balance/contacts **+ market explainer** end to end (stream D ran in parallel since Fri). **15:00 checkpoint: voice payment + "why did SOL move?"** |
| 15:00–19:00 | Approvals with **simulated preview** (explain-before-you-sign), swaps (§6b), Siri Shortcut published, lookalike detection. |
| 19:00–23:00 | Automations (one rule type + cron) + morning brief, attack page (`/news/evil`) + skipPreflight failed-tx flow, extension highlight→save. **Start onboarding attendees** (devnet USDC, "hack my AI" challenge). Try §6b option B if spike allowed it. |
| 23:00–01:00 | Fix what's broken. Set a DCA rule so it runs overnight (real "while I slept" data for the brief). **Sleep.** |

### Sun
| Time | Goal |
|---|---|
| 10:00–12:00 | Polish only. No new features. Collect stats (users, payments, attack attempts). |
| 12:00–13:30 | **Record backup demo video.** Slides (5). |
| 13:30–15:00 | Rehearse pitch 3× with timer, submit early (~14:30). |
| 17:00 | Pitch. Type to Siri on if hall is loud. |

### Cut order (if behind)
1. Demo merchant / booking → 2. web push (realtime page is enough) → 3. guardian alerts → 4. token safety check →
5. extension (save contacts by paste in PWA) → 6. mainnet swaps (stay on devnet test tokens) → 7. PWA chat (Type to Siri) →
8. morning brief (show rule runs in activity feed instead).

**Never cut:** on-chain allowance · AI agent · Face ID approval · the stolen-key proof (it replaced the attack demo, §11) · **market explainer** (Solana bounty) ·
**explain-before-you-sign simulation** · **one automation rule** (the "trades while you sleep" line).
Minimum viable demo (≈18–22h) must exist by **Sat night**.

---

## 15. Validation plan (what most teams won't have)

- Saturday: give 15–20 attendees devnet USDC + PWA link; they pay each other, ask market questions, set a DCA rule by voice.
- **"Hack my AI" challenge**: anyone who tricks the AI into paying them wins a small prize (coffee/snacks). Log every attempt.
- Track in `events`: users, payments, approvals, attack attempts, attack successes (target: 0). Put the numbers on the closing slide.
- Superteam folks on site = best testers + Solana help → ask them early (and they're the sponsor).

## 16. Pitch (3 min, 6 slides)

Deck: `design/pitch/index.html`, word-for-word script with timings: `design/pitch/script.md`. Spine (Nov 28): agent-first.

1. **Hook** — AI agents are about to move our money. Today: hand over your keys, or approve every single thing.
2. **The idea** — an allowance, not your keys: inside a daily limit the agent acts on its own, and the limit is on-chain.
3. **What the agent does** — explains, acts, runs rules while you sleep → **live demo**, the 40-second cut of §4 (steps 2–4).
4. **Why you can trust it** — bounded by the blockchain; the stolen-key transaction as a QR (§4 step 8).
5. **Live + business** — production numbers (`bun design/pitch/stats.ts --write`), 0.1% of every swap.
6. **What's next + ask** — mainnet with Jupiter routes, Siri / iMessage / native iOS, agents that pay merchants, recovery.

## 17. Judge Q&A prep

- *AI/server hacked?* → worst case = your daily limit, per day, until you lower it (removing the AI key is not in the app yet, §6). The chain enforces that cap; nothing we run can raise it.
  What the AI may sell (SOL, BTC, ETH) the key can only send to Lune's swap account: a thief cannot route it to himself.
- *So the AI could pay a stranger?* → our server only lets it pay contacts you saved with your own signature, and the AI has no way to
  add one. That rule is ours, not the chain's — so the promise we make is the cap. On-chain recipient lists work on Swig (we tested them); roadmap.
- *Lost phone / new device?* → the passkey syncs via iCloud / Google, so a new phone or another browser just signs in. Otherwise
  each device has its own key and any device that owns the wallet lets a new one in: a QR from the wallet ("Add to phone") or a
  code from the new device ("I already have Lune"), both an on-chain `add_signer` that an owner signs. Keys never move between
  devices. Every device lost → social recovery, on the roadmap.
- *Non-custodial really?* → we hold only the capped AI key and a fee payer; neither can pay anyone more than your on-chain daily limit.
- *Business model?* → 0.1% of every swap (see "How does Lune make money?" below); later, premium tiers (higher limits, business).
- *What about prompt injection?* → we don't claim the model can't be fooled, and the wallet doesn't depend on it: a fooled agent still
  has only its allowance. It pays saved contacts only (our server), spends at most the daily limit and sells only into the swap (the
  chain). We tested the worst case instead of the prompt: the agent's key itself, stolen (§4 step 8).
- *Unit economics?* → account created only after first deposit; ~cents per tx, gas sponsored.
- *Competition?* → Privy/Turnkey/AgentKit are dev infra; we're the consumer product. Phantom has no AI allowance layer.
- *Regulation?* → non-custodial; we never control user funds.
- *Why Solana?* → sub-second, sub-cent, mature smart accounts, passkey (secp256r1) support, Jupiter liquidity.
- *Is this financial advice?* → no: it explains what happened with sources and executes what *you* ask or rules *you* set.
- *Can the AI lose my money trading?* → only within the allowance you set, and only via rules you approved once. Worst case is capped on-chain.
- *Where does market data come from?* → Jupiter prices, Helius on-chain data, cited news sources; every number comes from a tool, not the model.
- *Paper or real swaps?* → real transactions with real SPL tokens on devnet, priced at Jupiter's mainnet quote; the tokens are our test tokens (tSOL), our bank is the other side (§6b). Never call them SOL.
- *How does Lune make money?* → 0.1% on swaps, taken on-chain in the same transaction, shown before you sign. On mainnet it is Jupiter's platform fee (§6b). Gas is on us.
- *The AI can sell my SOL. Can a thief with its key?* → not to himself. On-chain the key may send SOL, BTC and ETH to one token account, Lune's swap counterparty; to any other address the chain answers `3006` (we show the failed transaction). Worst case you are sold out or your tokens sit with Lune, never with the attacker.

## 18. Risks & verify list

| Risk | Mitigation |
|---|---|
| ~~Swig limits don't behave on devnet~~ | Verified by the spike (§6) |
| Passkey (secp256r1) signing from a real browser (clientDataJSON format) | Proven with a software authenticator only — test on iOS Safari + Chrome early; fallback: phone approves nothing, extension signs everything |
| "AI only pays contacts" is server-enforced, not on-chain | Pitch the cap and "sells only into the swap" as the on-chain guarantees; keep the demo wallet's balance above the daily cap so the stolen-key run is refused on-chain |
| iOS PWA storage split / flaky push | Passkeys + realtime approval page |
| Devnet RPC/faucet flakiness | Helius; pre-funded bank wallet |
| The live demo stalls on stage (Wi-Fi, model latency) | Go back one slide: the deck's screenshots tell the same story; the refused transaction is a QR on slide 4; backup video |
| Venue Wi-Fi dies | Phone hotspot; backup video |
| Scope creep | Cut order §14; feature freeze Sun 10:00 |
| Pre-built code rule | Ask organizers before writing code |
| Model hallucinates market facts | Every number from a tool; cite sources; "explain, don't advise" prompt rule |
| Market APIs rate-limit / change | Cache prices (30–60s); fallback provider; pre-warm before pitch |
| Jupiter can't run through the smart account | Devnet swaps settle against our bank at Jupiter's price (§6b); mainnet routing is the production story |
| Cron misses a run / double-runs | Idempotency key `rule_id:period`; the activity feed and the rule's runs show what actually ran |
| Scope creep (bigger now) | Cut order §14; feature freeze Sun 10:00 |

**Verified:** Swig recurring limit (the cap) incl. stolen-key attempts, ed25519 + secp256r1 owners, passkey-signed allowance change on devnet (§6). On-chain destination limits: used for what the AI may sell (the bank only); as a recipient allowlist for payments — works, not used.
**Verify (marked uncertain):** real-browser passkey assertion against Swig · Swig mainnet build behaves like devnet · Swig audit status · Phantom has no AI-permission layer ·
smart account executing Jupiter swap instructions (mainnet) · Solana bounty exact requirements.
(Settled since: web search runs keyless through Jina's reader, not an OpenRouter plugin; price history comes from Jupiter's
chart API with CoinGecko as fallback; Vercel Pro runs the rule runner every 15 min and could go to every minute; the
Shortcuts question went with Siri.)

---
*Last updated: Nov 28, 2026*
