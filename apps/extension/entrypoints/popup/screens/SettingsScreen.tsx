import { ChevronRight, Lock, Monitor, MonitorSmartphone, Moon, Smartphone, Sun } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { AddressText } from '@/components/ui/AddressText';
import { Button } from '@/components/ui/Button';
import { Card } from '@lune/ui/chat';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useSettings } from '@/hooks/useSettings';
import { useLock, useVaultStatus } from '@/hooks/useVault';
import { AUTO_LOCK_OPTIONS, type ThemeSetting } from '@/lib/settings';
import { useRouter } from '../router';
import { TouchIdSetting } from './settings/TouchIdSetting';
import { SegmentedControl, type SegmentOption } from '@/components/ui/SegmentedControl';

const LOCK_OPTIONS: SegmentOption<number>[] = AUTO_LOCK_OPTIONS.map((minutes) => ({ value: minutes, label: `${minutes} min` }));
const THEME_OPTIONS: SegmentOption<ThemeSetting>[] = [
  { value: 'night', label: 'Night', icon: <Moon /> },
  { value: 'day', label: 'Day', icon: <Sun /> },
  { value: 'system', label: 'System', icon: <Monitor /> },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-2">
      <h2 id={id} className="px-1 text-[15px] font-medium">
        {title}
      </h2>
      <Card className="grid grid-cols-1 gap-4">{children}</Card>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="grid grid-cols-1 gap-0.5">
        <p className="text-[14px] font-medium">{label}</p>
        {hint && <p className="text-[13px] text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function LinkRow({ icon, title, hint, onClick }: { icon: ReactNode; title: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="-m-2 flex items-center gap-3 rounded-xl p-2 text-left transition-[background-color,transform] duration-150 hover:bg-surface-2 active:scale-[0.98] motion-reduce:active:scale-100">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent [&_svg]:size-[18px]" aria-hidden>
        {icon}
      </span>
      <span className="grid min-w-0 flex-1 grid-cols-1 gap-0.5">
        <span className="text-[14px] font-medium">{title}</span>
        <span className="text-[13px] text-muted">{hint}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
    </button>
  );
}

export function SettingsScreen() {
  const { back, push } = useRouter();
  const { settings, update } = useSettings();
  const lock = useLock();
  const publicKey = useVaultStatus().data?.publicKey;

  return (
    <>
      <ScreenHeader title="Settings" onBack={back} />
      <div className="scrollbar-thin grid flex-1 grid-cols-1 content-start gap-5 overflow-y-auto px-4 pb-6">
        <Section title="Security">
          <Field label="Lock after">
            <SegmentedControl label="Lock after" options={LOCK_OPTIONS} value={settings.autoLockMinutes} onChange={(autoLockMinutes) => update({ autoLockMinutes })} />
          </Field>
          <TouchIdSetting />
          <Button variant="secondary" block loading={lock.isPending} icon={<Lock className="size-4" />} onClick={() => lock.mutate()}>
            Lock now
          </Button>
        </Section>

        <Section title="Appearance">
          <SegmentedControl label="Theme" options={THEME_OPTIONS} value={settings.theme} onChange={(theme) => update({ theme })} />
        </Section>

        <Section title="Devices">
          <LinkRow icon={<Smartphone />} title="Add to phone" hint="Approve with Face ID" onClick={() => push({ name: 'pairing' })} />
          <LinkRow icon={<MonitorSmartphone />} title="Add a device" hint="Enter the code another device shows" onClick={() => push({ name: 'add-device' })} />
        </Section>

        <Section title="Owner key">
          <Field label="This browser's public key">
            {publicKey ? <AddressText address={publicKey} copyable /> : <p className="text-[13px] text-muted">Unavailable while locked.</p>}
          </Field>
        </Section>
      </div>
    </>
  );
}
