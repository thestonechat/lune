/** DEV ONLY — sample page for the in-page select-to-save UI (content scripts don't run on extension pages). */
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/ui/Brand';
import { Button } from '@/components/ui/Button';
import { Eyebrow } from '@/components/ui/Eyebrow';
import { useSelectionCard } from '@/components/selection/store';
import { useSettings } from '@/hooks/useSettings';
import { ADDRESSES } from '@/lib/api/mock/data';
import { resolveTheme } from '@/lib/settings';
import { FORCED_STATES, NEW_ADDRESS, NEWS, rangeOf, SLACK } from './fixtures';

function Message({ author, time, children }: { author: string; time: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-[14px] font-semibold text-accent" aria-hidden>
        {author[0]}
      </span>
      <div className="min-w-0">
        <p className="text-[14px]">
          <span className="font-semibold">{author}</span> <span className="text-[12px] text-muted">{time}</span>
        </p>
        <p className="text-[15px] leading-6 [overflow-wrap:anywhere]">{children}</p>
      </div>
    </div>
  );
}

const Addr = ({ id, children }: { id: string; children: string }) => (
  <code id={id} className="rounded bg-surface-2 px-1 font-mono text-[13px]">
    {children}
  </code>
);

export function Playground() {
  const open = useSelectionCard((s) => s.open);
  const { settings, update } = useSettings();
  const night = resolveTheme(settings.theme) === 'night';
  const live = (text: string, anchor: string) => open({ text, range: rangeOf(anchor), page: SLACK });

  return (
    <div className="mx-auto grid max-w-[1080px] gap-8 px-8 py-10 lg:grid-cols-[1fr_300px]">
      <main className="grid content-start gap-8">
        <header className="grid gap-1">
          <Eyebrow>Dev only · not shipped</Eyebrow>
          <h1 className="flex items-baseline gap-3 text-[22px] font-semibold">
            <Wordmark /> select-to-save playground
          </h1>
          <p className="text-[14px] text-muted">Select an address below (or a whole message) to get a Save chip next to each address. Same components and stylesheet as the content script.</p>
        </header>

        <section data-sample-url={SLACK.url} data-sample-title={SLACK.title} className="rounded-card border border-line bg-surface p-4">
          <Eyebrow># design</Eyebrow>
          <Message author="Nika" time="10:42">
            Landing page invoice is in the thread. Same wallet as always: <Addr id="sample-known">{ADDRESSES.nika}</Addr>
          </Message>
          <Message author="Nika (new account)" time="11:07">
            Hey! Lost access to my old wallet, please use this one from now on: <Addr id="sample-lookalike">{ADDRESSES.nikaLookalike}</Addr>
          </Message>
          <Message author="Levan" time="11:15">
            Splitting the studio rent this month — my address is <Addr id="sample-new">{NEW_ADDRESS}</Addr>
          </Message>
        </section>

        <article data-sample-url={NEWS.url} data-sample-title={NEWS.title} className="grid gap-2 rounded-card border border-line bg-surface p-4">
          <Eyebrow>Markets</Eyebrow>
          <h2 className="font-display text-[26px] leading-8">{NEWS.title}</h2>
          <p className="text-[15px] leading-6">
            Solana fell about 6% on Tuesday, its steepest one-day drop in a month, as net inflows into spot SOL funds slowed for a third straight session
            and traders took profit after last week's rally. Analysts pointed to rising funding rates and a large token unlock scheduled for Friday.
          </p>
        </article>
      </main>

      <aside className="grid content-start gap-5 lg:sticky lg:top-10">
        <div className="grid gap-2">
          <Eyebrow>Live flows (real messages)</Eyebrow>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => live(ADDRESSES.nika, 'sample-known')}>
              Known contact
            </Button>
            <Button size="sm" variant="secondary" onClick={() => live(ADDRESSES.nikaLookalike, 'sample-lookalike')}>
              Lookalike
            </Button>
            <Button size="sm" variant="secondary" onClick={() => live(NEW_ADDRESS, 'sample-new')}>
              First-time
            </Button>
            <Button size="sm" variant="secondary" onClick={() => open({ text: 'gm, rent is due Friday', range: null, page: SLACK })}>
              Not an address
            </Button>
          </div>
        </div>
        <div className="grid gap-2">
          <Eyebrow>Forced card states</Eyebrow>
          <div className="flex flex-wrap gap-2">
            {FORCED_STATES.map((state) => (
              <Button key={state.label} size="sm" variant="secondary" onClick={() => open({ text: state.address, range: rangeOf(state.anchor), page: SLACK, initialStep: state.step })}>
                {state.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="grid gap-2">
          <Eyebrow>Theme</Eyebrow>
          <Button size="sm" variant="secondary" className="justify-self-start" onClick={() => update({ theme: night ? 'day' : 'night' })}>
            Switch to {night ? 'day' : 'night'}
          </Button>
        </div>
      </aside>
    </div>
  );
}
