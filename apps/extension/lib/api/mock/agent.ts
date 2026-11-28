/**
 * MOCK — scripted agent replies for the demo flows (PLAN.md §4), as ordered steps that lib/agent/mock-transport.ts
 * plays back as a live event stream. The real agent streams the same events from packages/agent.
 *
 * Planning only reads the state; every write lives in a step's `effect`, applied when that step completes —
 * so stopping a run before "Sending…" finishes really sends nothing. Step vocabulary: agent-steps.ts; money flows:
 * agent-payments.ts.
 */
import { formatMoney, formatPct, formatUsd } from '@/lib/format';
import { findTicker, portfolioOf, solChart, solNews, solSources, tokenCheck } from './agent-widgets';
import { attack, buy, dca, overLimit, pay } from './agent-payments';
import { say, tool, type MockStep, type Request } from './agent-steps';
import { SOL_CHANGE_24H_PCT, TUSD, type MockState } from './data';

const DROP = Math.abs(SOL_CHANGE_24H_PCT);

function marketExplainer(): MockStep[] {
  return [
    tool('get_price_history', 'Checking SOL price…', 800, { doneLabel: 'Checked SOL price in the last 24 hours', widgets: [solChart()] }),
    tool('get_onchain_flows', 'Reading on-chain flows…', 1100, { doneLabel: 'Checked on-chain flows' }),
    tool('web_search', 'Searching news…', 1000, { doneLabel: 'Searched the news' }),
    say(
      `SOL fell ${DROP}% overnight. About $410M of SOL left Binance [1] and a few large holders moved theirs into staking [2], all while weekend liquidity was thin. Outflows peaked around 3am [3]; the price has won back part of the drop since 6am.`,
    ),
    { kind: 'show', widget: solSources() },
  ];
}

function portfolio(state: MockState): MockStep[] {
  const p = portfolioOf(state);
  return [
    tool('get_portfolio', 'Reading your balances…', 800, { doneLabel: 'Checked your balances', widgets: [{ type: 'portfolio', portfolio: p }] }),
    say(`You're at ${formatUsd(p.totalUsd)}, ${formatPct(p.change24hPct ?? 0)} in 24 hours. Almost all of that move is SOL, which fell ${DROP}% overnight; your tUSD is steady.`),
  ];
}

function news(): MockStep[] {
  return [
    tool('web_search', 'Searching news…', 1100, { doneLabel: 'Searched the news', widgets: [solNews()] }),
    say(`Three stories are moving SOL today: a large outflow from Binance, big holders staking ahead of next week's upgrade, and thin weekend trading that made both hit harder.`),
  ];
}

function token(symbol: string): MockStep[] {
  const { widget, verdict } = tokenCheck(symbol);
  return [tool('check_token', `Checking ${symbol}…`, 1100, { doneLabel: `Checked ${symbol}'s holders and liquidity`, widgets: [widget] }), say(verdict)];
}

function aboutSelection(request: Request): MockStep[] {
  const snippet = (request.context ?? '').replace(/\s+/g, ' ').trim();
  const short = snippet.length > 90 ? `${snippet.slice(0, 90)}…` : snippet;
  return [
    tool('read_selection', 'Reading the selection…', 600, { doneLabel: 'Read the selection' }),
    tool('get_price_history', 'Checking SOL price…', 800, { doneLabel: 'Checked SOL price in the last 24 hours', widgets: [solChart()] }),
    tool('web_search', 'Searching news…', 1000, { doneLabel: 'Searched the news' }),
    say(`“${short}” — that's a claim about where SOL is heading, without numbers I can check. What the data shows: SOL is down ${DROP}% today after a large exchange outflow [1], with some of it moving into staking [2].`),
    { kind: 'show', widget: solSources() },
  ];
}

/** Very small intent matcher — enough to drive the demo script with natural phrasing. Reads `state`; writes go in step effects. */
export function answer(state: Readonly<MockState>, request: Request): MockStep[] {
  const text = request.text.toLowerCase();
  const payMatch = /(?:send|pay)\s+(\w+)\s+\$?(\d+(?:\.\d+)?)/.exec(text) ?? /(?:send|pay)\s+\$?(\d+(?:\.\d+)?)\D+?to\s+(\w+)/.exec(text);

  if (/article|read this|this page/.test(text)) return attack();
  if (/\b(test|prove|try)\b.*\blimit\b|\bover (my|the|your) limit\b|\bhacked\b/.test(text)) return overLimit(state);
  if (/\bevery\b|\bdaily\b|\bdca\b/.test(text)) return dca(text);
  if (payMatch) {
    const [a, b] = [payMatch[1]!, payMatch[2]!];
    return /^\d/.test(a) ? pay(state, Number(a), b) : pay(state, Number(b), a);
  }
  if (/\b(buy|swap)\b/.test(text)) return buy();
  if (/allowance|limit|left to spend/.test(text) && state.allowance) {
    return [
      tool('get_allowance', 'Checking your allowance…', 600, { doneLabel: 'Checked your daily limit', widgets: [{ type: 'allowance', allowance: state.allowance }] }),
      say(
        `You've let me spend up to ${formatMoney({ token: TUSD, amount: state.allowance.periodLimit })} a day, and ${formatMoney({ token: TUSD, amount: state.allowance.remaining })} is left today. The blockchain enforces that cap, not me — and Lune only lets me pay people you've saved.`,
      ),
    ];
  }
  if (/portfolio|balance|holdings|how am i doing/.test(text)) return portfolio(state);
  if (/\bnews\b|headlines/.test(text)) return news();
  if (/token|safe|risk|rug/.test(text)) return token(findTicker(`${request.context ?? ''} ${request.text}`));
  if (request.context) return aboutSelection(request);
  if (/sol|market|price|dump|move|why/.test(text)) return marketExplainer();
  return [say(`I can explain market moves, check what a transaction will really do before you sign, and pay your saved contacts inside the allowance you set. Try “Why did SOL move today?”`)];
}
