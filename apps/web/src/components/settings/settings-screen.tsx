"use client";

import { UNNAMED_OWNER } from "@lune/core/contracts";
import { useMe } from "@/hooks/use-me";
import { SectionTitle } from "@/components/ui/card";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Wordmark } from "@/components/ui/lune-mark";
import { ScreenHeader } from "@/components/ui/screen";
import { tapViewportDebug } from "@/components/shell/viewport-debug";
import { DevicesSection } from "./devices-section";
import { SignOutRow } from "./sign-out-row";
import { ThemeSwitch } from "./theme-switch";

const VERSION = "0.1.0";

export function SettingsScreen() {
  const { data: me } = useMe();
  return (
    <>
      <ScreenHeader title="You" subtitle={me ? (me.user.displayName === UNNAMED_OWNER ? "Your wallet" : `${me.user.displayName}’s wallet`) : " "} />
      <div className="space-y-7">
        <DevicesSection />
        <section>
          <SectionTitle>Appearance</SectionTitle>
          <ThemeSwitch />
        </section>
        <section>
          <SectionTitle>About</SectionTitle>
          <ListGroup>
            <ListRow title="Version" onClick={tapViewportDebug} trailing={<span className="font-mono text-[14px] text-muted">{VERSION}</span>} />
          </ListGroup>
        </section>
        <SignOutRow />
        <footer className="flex flex-col items-center gap-1.5 pt-4 pb-2 text-center">
          <Wordmark className="text-[40px] text-ink" />
          <p className="text-[13px] text-muted">The wallet you can safely hand to an AI.</p>
        </footer>
      </div>
    </>
  );
}
