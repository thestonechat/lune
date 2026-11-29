/** Plain-words descriptions for the approval card. */
import type { ApprovalPayload, RuleParams } from '@lune/core/contracts';
import { formatMoney, formatUsd, shortAddress } from '@/lib/format';
import { swapSide } from '@/components/wallet/approvalMeta';

export function cadence(seconds: number): string {
  if (seconds === 3_600) return 'every hour';
  if (seconds === 86_400) return 'every day';
  if (seconds === 604_800) return 'every week';
  return seconds % 86_400 === 0 ? `every ${seconds / 86_400} days` : `every ${Math.round(seconds / 3_600)} hours`;
}

export function describeRule(params: RuleParams): string {
  switch (params.kind) {
    case 'dca':
      return `Buys ${formatMoney(params.spend)} worth of ${params.buy.symbol} ${cadence(params.everySeconds)}.`;
    case 'price_trigger':
      return `${params.side === 'buy' ? 'Buys' : 'Sells'} ${formatMoney(params.spend)} of ${params.token.symbol} once it goes ${params.when} ${formatUsd(params.priceUsd)}.`;
    case 'recurring_pay':
      return `Pays ${params.to.name ?? shortAddress(params.to.address)} ${formatMoney(params.amount)} ${cadence(params.everySeconds)}.`;
    case 'brief':
      return `Writes your brief in the chat every day at ${params.at}.`;
  }
}

/** `base`: the wallet's main token mint, for how a swap reads (see `swapSide`). */
export function describeApproval(payload: ApprovalPayload, base?: string | null): { title: string; detail: string | null; confirm: string } {
  switch (payload.kind) {
    case 'payment':
      return { title: `Send ${formatMoney(payload.amount)} to ${payload.to.name ?? shortAddress(payload.to.address)}`, detail: payload.memo ? `Note: ${payload.memo}` : null, confirm: 'Approve & send' };
    case 'swap': {
      const side = swapSide(payload.sell, payload.buy, base);
      if (side === 'buy') return { title: `Buy ${formatMoney(payload.buy)}`, detail: `For ${formatMoney(payload.sell)} · ${payload.route}`, confirm: 'Approve swap' };
      if (side === 'sell') return { title: `Sell ${formatMoney(payload.sell)}`, detail: `For ${formatMoney(payload.buy)} · ${payload.route}`, confirm: 'Approve swap' };
      return { title: `Swap ${payload.sell.token.symbol} → ${payload.buy.token.symbol}`, detail: `${formatMoney(payload.sell)} for ${formatMoney(payload.buy)} · ${payload.route}`, confirm: 'Approve swap' };
    }
    case 'create_rule':
      return { title: payload.name, detail: describeRule(payload.params), confirm: 'Approve rule' };
    case 'add_contact_address':
      return { title: `Save ${payload.contactName}'s address`, detail: shortAddress(payload.address), confirm: 'Approve' };
    case 'remove_contact_address':
      return { title: `Remove ${payload.contactName}'s address`, detail: shortAddress(payload.address), confirm: 'Approve' };
    case 'update_allowance': {
      const limit = formatMoney({ token: payload.token, amount: payload.periodLimit });
      return { title: `Let Lune spend up to ${limit} ${payload.periodSeconds === 86_400 ? 'a day' : cadence(payload.periodSeconds)}`, detail: null, confirm: 'Approve' };
    }
    case 'add_signer':
      return { title: `Add ${payload.label} as an owner device`, detail: null, confirm: 'Approve' };
    case 'remove_signer':
      return { title: `Remove ${payload.label ?? 'a device'}`, detail: null, confirm: 'Approve' };
  }
}
