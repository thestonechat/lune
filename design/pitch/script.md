# Lune — 3-minute pitch script

Deck: `design/pitch/index.html` (live at https://lune.money/pitch).
Keys: → / space / click = next, ← = back, **F** fullscreen, **N** speaker notes (with a clock that starts on the first click; **R** resets it), 1–6 jump to a slide (5 = business, then Live demo; 4 = the phone screenshots, the fallback if the demo stalls).
A clicker works too (it sends PageDown / PageUp).

Target: about 150 words a minute. Times are cumulative.

| # | Slide | Time | Ends at |
|---|---|---|---|
| 1 | AI agents are about to move our money | 20s | 0:20 |
| 2 | An allowance, not your keys | 25s | 0:45 |
| 3 | Bounded by the blockchain, not by trust | 30s | 1:15 |
| 4 | Ask. It acts. Even while you sleep | 20s | 1:35 |
| 5 | How Lune makes money → **Live demo** | 25s + 40s demo | 2:40 |
| 6 | What's next + ask → close | 20s | 3:00 |

## 1 · Hook (0:00–0:20)

AI agents are about to handle our money: trading, paying people, buying things for us.
Today there are only two ways to let them. Hand the agent your keys, and one bad prompt can empty your wallet.
Or approve every single thing it does, and then it isn't really an agent.

## 2 · The idea (0:20–0:45)

Lune is the first wallet you can actually trust an AI agent with.
The agent gets an allowance, not your keys. Inside a daily limit it acts on its own: it buys, sells and pays without asking you.
That limit isn't a setting on our server. It's written into a smart account on Solana, so the blockchain enforces it.
Anything beyond it needs you, with Face ID. No seed phrase.

## 3 · Why you can trust it (0:45–1:15)

Why can you trust it? Because it's bounded by the blockchain, not by trust.
The most the agent can ever move is your daily limit. What it sells can only go into the swap, never to another wallet.
It only pays people you saved. Everything else is your Face ID.
We tested it the hard way: we stole the agent's key and tried to send its SOL to ourselves. Solana refused.
The transaction is public: scan it.

## 4 · What the agent does (1:15–1:35)

So what does it do? You just talk to it, or send it a voice message. It explains the market with live prices, charts and news.
It acts: buy ten dollars of SOL, sell half, pay Nika.
And it runs rules while you sleep: buy every day, sell if the price drops, and a morning brief that's waiting in the chat at eight.

## 5 · Business (1:35–2:00), then the demo (2:00–2:40)

How do we make money? 0.1% of every swap, taken on-chain in the same transaction. On mainnet that's Jupiter's platform fee.
And the AI is cheap: a small open model. A whole day of agent, a morning brief and ten chats, costs about five cents.
A ten-dollar trade earns us a cent; the AI behind it costs a third of that. DCA and rules don't touch the model.
It's live at lune dot money, and as a Chrome extension. Let me show you. *(click: "Live demo")*

**Demo, about 40 seconds, phone mirrored:**
1. Open Ask Lune: this morning's brief is already in the chat (posted by the "brief me at 8" rule).
2. Ask: "Why did SOL move today?" → price chart + news.
3. Say: "Buy $10 of SOL" → done, no Face ID.
4. Open Activity: the buy is there, made by the agent.

If Wi-Fi or the phone stalls: don't fight it. Press **4** (the phone screenshots tell the same story), then **6** and carry on.

## 6 · What's next + ask (2:40–3:00)

Next: mainnet with real Jupiter routes, talking to it from Siri and iMessage, and agents that pay merchants at checkout, all under the same on-chain limits.
Help us take it to mainnet. *(click: close)*
Lune. The wallet you can safely hand to an AI. Thank you.

## The cost numbers (slide 5)

Sources: OpenRouter's billed cost per agent run (`agent_runs.cost_usd`, the sum of every model call in the run), on lune.money for Nov 28–29 (32 runs, all routed to Wafer), cross-checked against about 500 Qwen runs from the Nov 28 reliability test (local database). Prices from `https://openrouter.ai/api/v1/models/qwen/qwen3.8-27b/endpoints` (Nov 29), in $ per million input / output tokens:
Cerebras fp16 0.99 / 1.49 · Nebius fp4 0.45 / 3.00 · Tenstorrent fp8 0.13 / 1.40 · Wafer fp8 0.06 / 1.96.

| Per agent run, Qwen 3.8 27B | Tokens in / out (mean) | Wafer, measured on lune.money | Cerebras, measured in the test |
|---|---|---|---|
| Chat (buy, sell, pay, "how am I doing") | 14k–26k / 0.4k–0.6k | $0.0035 | $0.014 |
| Market explainer ("why did SOL move") | 46k–49k / 1.7k–2.1k | $0.006 | $0.045 |
| Morning brief (rule) | 27k–32k / 4.7k–5.5k | $0.011 | ≈ $0.040 (list price) |

- A day with 1 brief + 8 chats + 2 explainers: about **$0.05** on Wafer (≈ $1.55 a month); about $0.25 with Cerebras first (≈ $7.40 a month).
- DCA, recurring payments and price triggers run without the model: $0 of AI. Voice messages add a speech-to-text call, not counted here.
- Revenue at 0.1%: a $10 trade = $0.01; a $5-a-day DCA is $150 a month swapped, so $0.15 a month.
- Margin, honestly: per trade, the fee beats the AI on any trade above about $3.50. Per user, someone who chats 10 times a day needs about $1,500 swapped a month to cover the AI on Wafer; a user who only reads the brief and DCAs costs about $0.33 a month.

## Keep it accurate (if a judge asks)

- On-chain: the agent's daily limit (Swig smart account, `TokenRecurringLimit`) and where its sells can go (only Lune's swap counterparty, `TokenDestinationLimit`; anything else fails with error 3006).
- Server-enforced, not on-chain: "only pays people you saved" (contacts are saved with the owner's signature; the agent has no tool to add one).
- Runs on Solana's test network (devnet) with Lune test tokens (tSOL, tBTC, tETH) priced at live Jupiter mainnet quotes. Never say "real SOL".
- Siri is roadmap, not built.
- Worst case with a stolen agent key: your daily limit per day until you lower it (there is no in-app button to remove the AI key yet); SOL/BTC/ETH can only be sold into Lune's swap, never sent to the thief.
- Cost math: "5 cents a day" is a measured day on lune.money with the cheapest route for our model (Wafer): a morning brief ($0.011) plus 10 chats (~$0.0035 each, ~$0.006 for a market explainer). For the demo we route to Cerebras first for speed, about 5× that; same model, the provider is one setting. The fee covers a heavy chatter from ~$1,500 swapped a month; it's a cent on a $10 trade, so the trades the agent makes pay for themselves. Users who chat a lot and trade little cost more than they pay; we don't claim otherwise.
- More answers: PLAN.md §17.

## Stats script (not used)

`design/pitch/stats.ts` counted live usage for the old "Live, right now" slide. The deck no longer has a stats block, so the script isn't used; it's kept for reference (`--write` now skips both decks: they have no stats block).
