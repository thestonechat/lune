import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useState } from 'react';
import { OrbitMark } from '@/components/ui/Brand';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useVaultStatus } from '@/hooks/useVault';
import { api } from '@/lib/api/client';
import { queries } from '@/lib/queries';
import { screen } from '@/lib/motion';
import { routeKey, useRoute, useRouter, type Route } from './router';
import { ActivityScreen } from './screens/ActivityScreen';
import { AddDeviceScreen } from './screens/devices/AddDeviceScreen';
import { ApprovalScreen } from './screens/ApprovalScreen';
import { ApprovalsScreen } from './screens/ApprovalsScreen';
import { ContactScreen } from './screens/ContactScreen';
import { ContactsScreen } from './screens/ContactsScreen';
import { HomeScreen } from './screens/HomeScreen';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { PairingScreen } from './screens/PairingScreen';
import { ReceiveScreen } from './screens/ReceiveScreen';
import { SendScreen } from './screens/SendScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SwapScreen } from './screens/SwapScreen';
import { TokenScreen } from './screens/TokenScreen';
import { UnlockScreen } from './screens/UnlockScreen';

/** Dev-only scenario switcher; the dynamic import sits behind a compile-time constant so production drops it. */
const DevPanel = import.meta.env.DEV ? lazy(() => import('./dev/DevPanel')) : null;

function RouteView({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'activity':
      return <ActivityScreen />;
    case 'contacts':
      return <ContactsScreen />;
    case 'contact':
      return <ContactScreen id={route.id} />;
    case 'approvals':
      return <ApprovalsScreen />;
    case 'approval':
      return <ApprovalScreen id={route.id} />;
    case 'pairing':
      return <PairingScreen initial={route.initial} />;
    case 'add-device':
      return <AddDeviceScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'send':
      return <SendScreen />;
    case 'swap':
      return <SwapScreen pair={route.pair} />;
    case 'token':
      return <TokenScreen mint={route.id} />;
    case 'receive':
      return <ReceiveScreen />;
  }
}

function Splash() {
  return (
    <div className="flex h-full items-center justify-center text-accent" role="status" aria-label="Loading Lune">
      <OrbitMark className="size-10 animate-pulse" />
    </div>
  );
}

/** Signing in or loading the wallet failed (offline, server down): not "no wallet", so never onboarding. */
function Unreachable({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  return (
    <div className="flex h-full flex-col justify-center">
      <EmptyState
        icon={<OrbitMark />}
        title="Can't reach Lune"
        action={
          <Button variant="secondary" loading={retrying} onClick={onRetry}>
            Try again
          </Button>
        }
      >
        Check your connection, then try again.
      </EmptyState>
    </div>
  );
}

export function App() {
  const vault = useVaultStatus();
  const route = useRoute();
  const direction = useRouter((s) => s.direction);
  const unlocked = !!vault.data?.unlocked;
  const wallet = useQuery({ ...queries.wallet(api), enabled: unlocked });
  const allowance = useQuery({ ...queries.allowance(api), enabled: unlocked && !!wallet.data });
  /** Setup stopped part-way (no wallet yet, or the AI allowance was never granted): resume it. */
  const setupIncomplete = unlocked && (wallet.data === null || allowance.data === null);
  /** Onboarding stays on screen through its own "done" step even though the vault flips to unlocked mid-flow. */
  const [onboarding, setOnboarding] = useState<{ resume: boolean } | null>(null);
  const finishOnboarding = () => {
    setOnboarding(null);
    useRouter.getState().reset();
    void wallet.refetch();
    void allowance.refetch();
  };

  let content;
  if (!vault.data) content = <Splash />;
  else if (onboarding || !vault.data.exists || setupIncomplete) {
    const resume = onboarding?.resume ?? vault.data.exists;
    content = <OnboardingScreen key="onboarding" resume={resume} onStart={() => setOnboarding({ resume })} onFinished={finishOnboarding} />;
  } else if (!unlocked) content = <UnlockScreen key="unlock" />;
  else if (wallet.isError && !wallet.data) content = <Unreachable retrying={wallet.isFetching} onRetry={() => void wallet.refetch()} />;
  else if (wallet.isPending || (wallet.data && allowance.isPending)) content = <Splash />;
  else
    content = (
      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <motion.div key={routeKey(route)} custom={direction} variants={screen} initial="enter" animate="center" exit="exit" className="absolute inset-0 flex flex-col">
          <RouteView route={route} />
        </motion.div>
      </AnimatePresence>
    );

  return (
    <div className="relative h-full overflow-hidden bg-bg">
      {content}
      {DevPanel && (
        <Suspense>
          <DevPanel />
        </Suspense>
      )}
    </div>
  );
}
