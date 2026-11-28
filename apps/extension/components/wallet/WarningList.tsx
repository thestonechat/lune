import type { Warning } from '@lune/core/contracts';
import { Callout, type CalloutTone } from '@/components/ui/Callout';

export const WARNING_TITLES: Record<Warning['code'], string> = {
  possible_manipulation: 'This request may come from a manipulated AI',
  lookalike_address: "Looks like a saved address, but isn't",
  first_time_recipient: 'New recipient',
  not_in_allowlist: 'Not one of your saved contacts',
  exceeds_allowance: "Over the agent's daily limit",
  drains_balance: 'Empties your balance',
  would_fail: 'Solana would reject this',
  high_price_impact: 'High price impact',
  unknown_token: 'Unknown token',
};

const TONES: Record<Warning['severity'], CalloutTone> = { danger: 'danger', warning: 'warning', info: 'info' };
const RANK: Record<Warning['severity'], number> = { danger: 0, warning: 1, info: 2 };

/** Manipulation first (it changes how to read everything else), then by severity. */
const byImportance = (a: Warning, b: Warning) =>
  Number(b.code === 'possible_manipulation') - Number(a.code === 'possible_manipulation') || RANK[a.severity] - RANK[b.severity];

/** Simulation / lookalike warnings, most important first. */
export function WarningList({ warnings }: { warnings: Warning[] }) {
  if (!warnings.length) return null;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      {[...warnings].sort(byImportance).map((w) => (
        <Callout key={w.code} tone={w.code === 'possible_manipulation' ? 'shield' : TONES[w.severity]} title={WARNING_TITLES[w.code]}>
          {w.message}
        </Callout>
      ))}
    </div>
  );
}

export const isManipulationSuspected = (warnings: Warning[] | undefined) => !!warnings?.some((w) => w.code === 'possible_manipulation');
