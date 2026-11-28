/**
 * DEV ONLY — scenario switcher. Loaded through `import.meta.env.DEV ? lazy(...) : null` in App.tsx, so production
 * builds never include it. Wallet scenarios run on the selected backend; AI and pairing scenarios seed the mock, so they
 * switch to it. Every scenario uses the real vault (dev password below).
 */
import type { PairingCreated, PairingStatus } from '@lune/core/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { useEffect, useState } from 'react';
import { browser, type PublicPath } from 'wxt/browser';
import { Sheet } from '@/components/ui/Sheet';
import { vaultKeys } from '@/hooks/useVault';
import { currentBackend, onBackendChange, setBackend, type Backend } from '@/lib/api/backend';
import { resetMock, seedApproval, seedBlockedAttack, seedLongContent, seedPairing } from '@/lib/api/mock/dev';
import { send } from '@/lib/messaging';
import { useRouter, type Route } from '../router';

const DEV_PASSWORD = 'lune-demo-1234';

async function ensureWallet(): Promise<void> {
  const status = await send({ type: 'vault.status' });
  if (!status.exists) {
    await send({ type: 'wallet.setup', password: DEV_PASSWORD, displayName: 'Demo', allowancePerDay: '50000000' });
    return;
  }
  if (!status.unlocked) await send({ type: 'vault.unlock', proof: { password: DEV_PASSWORD } });
}

interface Scenario {
  label: string;
  hint: string;
  run: () => Promise<Route | null | 'keep'>;
}

/** Seeded scenarios only exist in the mock. */
const onMock =
  (run: () => Promise<Route>) =>
  async (): Promise<Route> => {
    await setBackend('mock');
    return run();
  };

async function freshInstall(): Promise<Route> {
  const backend = await currentBackend();
  await browser.storage.local.clear(); // also drops the backend choice — put it back
  await setBackend(backend);
  if (backend === 'mock') await resetMock();
  return { name: 'home' };
}

const pairing = (status: Extract<PairingStatus, 'pending' | 'claimed' | 'completed' | 'expired'>) => async (): Promise<Route> => {
  await setBackend('mock');
  await ensureWallet();
  const initial: PairingCreated = await seedPairing(status);
  return { name: 'pairing', initial };
};

const SCENARIOS: { group: string; items: Scenario[] }[] = [
  {
    group: 'Wallet · selected backend',
    items: [
      { label: 'Fresh install', hint: 'Onboarding on this backend', run: freshInstall },
      {
        label: 'Locked',
        hint: `Dev password: ${DEV_PASSWORD}`,
        run: async () => {
          if (!(await send({ type: 'vault.status' })).exists) await ensureWallet();
          await send({ type: 'vault.lock' });
          return { name: 'home' };
        },
      },
      { label: 'Unlocked home', hint: 'Demo data', run: async () => (await ensureWallet(), { name: 'home' }) },
    ],
  },
  {
    group: 'AI · mock',
    items: [
      { label: 'Pending approval', hint: 'Buy SOL with 40 tUSD', run: onMock(async () => (await ensureWallet(), { name: 'approval', id: await seedApproval('normal') })) },
      { label: 'Manipulated approval', hint: '“AI may have been manipulated”', run: onMock(async () => (await ensureWallet(), { name: 'approval', id: await seedApproval('manipulated') })) },
      { label: 'Long content', hint: 'Overflow stress test', run: onMock(async () => (await ensureWallet(), await seedLongContent(), { name: 'home' })) },
      { label: 'Blocked attempts', hint: 'Unknown recipient + over limit', run: onMock(async () => (await ensureWallet(), await seedBlockedAttack(), { name: 'activity' })) },
      {
        label: 'Lookalike on select-to-save',
        hint: 'Opens the playground page',
        run: async () => (await browser.tabs.create({ url: browser.runtime.getURL('/playground.html' as PublicPath) }), 'keep'),
      },
    ],
  },
  {
    group: 'Add to phone · mock',
    items: [
      { label: 'Waiting for phone', hint: 'Claims after ~8s', run: pairing('pending') },
      { label: 'Phone connected', hint: 'iPhone created a passkey', run: pairing('claimed') },
      { label: 'Paired', hint: 'Done', run: pairing('completed') },
      { label: 'Code expired', hint: 'Refresh state', run: pairing('expired') },
    ],
  },
];

const BACKENDS: { value: Backend; label: string }[] = [
  { value: 'real', label: 'Real server' },
  { value: 'mock', label: 'Mock' },
];

function useBackend(): Backend | null {
  const [backend, setValue] = useState<Backend | null>(null);
  useEffect(() => {
    void currentBackend().then(setValue);
    return onBackendChange(setValue);
  }, []);
  return backend;
}

export default function DevPanel() {
  const backend = useBackend();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const client = useQueryClient();

  const run = async (scenario: Scenario) => {
    setBusy(scenario.label);
    setError(null);
    try {
      const route = await scenario.run();
      await client.invalidateQueries();
      await client.refetchQueries({ queryKey: vaultKeys.status });
      if (route && route !== 'keep') {
        const router = useRouter.getState();
        router.reset();
        if (route.name !== 'home') router.push(route);
      }
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open dev scenarios"
        className="fixed top-1/2 right-0 z-40 inline-flex h-7 w-5 -translate-y-1/2 items-center justify-center rounded-l-md border border-r-0 border-warn/40 bg-surface text-warn opacity-50 hover:opacity-100 focus-visible:opacity-100 [&_svg]:size-3"
      >
        <FlaskConical />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Dev scenarios" description="Development builds only. Production always uses the real server.">
        <div className="scrollbar-thin grid max-h-[420px] gap-3 overflow-y-auto">
          <div role="radiogroup" aria-label="Backend" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface-2 p-1">
            {BACKENDS.map((b) => (
              <button
                key={b.value}
                type="button"
                role="radio"
                aria-checked={backend === b.value}
                disabled={!!busy}
                onClick={() => void setBackend(b.value).then(() => client.invalidateQueries())}
                className="rounded-lg px-3 py-1.5 text-[13px] font-medium text-muted aria-checked:bg-accent-soft aria-checked:text-accent disabled:opacity-50"
              >
                {b.label}
              </button>
            ))}
          </div>
          {SCENARIOS.map(({ group, items }) => (
            <section key={group} className="grid gap-1">
              <h3 className="font-mono text-[11px] tracking-[0.08em] text-muted uppercase">{group}</h3>
              {items.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  disabled={!!busy}
                  onClick={() => void run(s)}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2 text-left hover:border-accent/50 disabled:opacity-50"
                >
                  <span className="text-[13px] font-medium">{s.label}</span>
                  <span className="truncate text-[12px] text-muted">{busy === s.label ? 'Running…' : s.hint}</span>
                </button>
              ))}
            </section>
          ))}
          {error && <p className="text-[12px] text-danger" role="alert">{error}</p>}
        </div>
      </Sheet>
    </>
  );
}
