import type { ReactNode } from 'react';
import { AllowanceSection } from '@/components/allowance/AllowanceSection';
import { RuleList } from './RuleList';

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid min-w-0 grid-cols-1 gap-2">
      <div className="px-1">
        <h2 className="text-[15px] font-medium">{title}</h2>
        <p className="text-[13px] text-muted">{hint}</p>
      </div>
      {children}
    </section>
  );
}

/** Side panel → agent settings: what the agent may spend on its own, and the automations it runs. */
export function AgentSettings() {
  return (
    <div className="scrollbar-thin grid min-h-0 flex-1 grid-cols-1 content-start gap-6 overflow-x-hidden overflow-y-auto px-4 py-4">
      <Section title="Daily limit" hint="The most Lune can spend a day without asking you.">
        <AllowanceSection />
      </Section>
      <Section title="Automations" hint="Things Lune does on a schedule for you.">
        <RuleList />
      </Section>
    </div>
  );
}
