import { ChevronLeft, LockKeyholeOpen, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AgentSettings } from '@/components/agent-settings/AgentSettings';
import { ChatPanel } from '@/components/agent/ChatPanel';
import { LockedPanel } from '@/components/agent/LockedPanel';
import { OrbitMark } from '@/components/ui/Brand';
import { EmptyState } from '@/components/ui/EmptyState';
import { IconButton } from '@/components/ui/IconButton';
import { useAgentChat } from '@/hooks/useAgentChat';
import { useAskContext } from '@/hooks/useAskContext';
import { useLock, useVaultStatus } from '@/hooks/useVault';
import { fast } from '@/lib/motion';

type View = 'loading' | 'offline' | 'setup' | 'locked' | 'chat' | 'settings';

/** "Ask Lune" side panel. Chat state lives here so locking hides the conversation without losing it. */
export function App() {
  const vault = useVaultStatus();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const unlockedView: View = settingsOpen ? 'settings' : 'chat';
  const view: View = vault.isError ? 'offline' : !vault.data ? 'loading' : !vault.data.exists ? 'setup' : vault.data.unlocked ? unlockedView : 'locked';
  const chat = useAgentChat(view === 'chat' || view === 'settings');
  const ask = useAskContext();
  // "Ask Lune about this" always lands in the chat.
  useEffect(() => {
    if (ask.context) setSettingsOpen(false);
  }, [ask.context]);
  const lock = useLock();

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line/70 pr-2 pl-4">
        {view === 'settings' ? (
          <IconButton label="Back to chat" className="-ml-2" onClick={() => setSettingsOpen(false)}>
            <ChevronLeft />
          </IconButton>
        ) : (
          <OrbitMark className="text-accent" />
        )}
        <h1 className="min-w-0 flex-1 truncate text-[14px] font-medium tracking-[-0.01em]">{view === 'settings' ? 'Agent settings' : 'Ask Lune'}</h1>
        {view === 'chat' && (
          <>
            <IconButton label="Agent settings" onClick={() => setSettingsOpen(true)}>
              <SlidersHorizontal />
            </IconButton>
            <IconButton label="Lock Lune" onClick={() => lock.mutate()} disabled={lock.isPending}>
              <LockKeyholeOpen />
            </IconButton>
          </>
        )}
      </header>
      <AnimatePresence mode="wait" initial={false}>
        <motion.main key={view} className="flex min-h-0 flex-1 flex-col" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: fast }}>
          {view === 'loading' && (
            <div className="flex flex-1 items-center justify-center text-accent" role="status" aria-label="Loading Lune">
              <OrbitMark className="size-10 animate-pulse" />
            </div>
          )}
          {view === 'offline' && <EmptyState icon={<OrbitMark />} title="Lune isn't responding">Close and reopen the side panel to try again.</EmptyState>}
          {view === 'setup' && <EmptyState icon={<OrbitMark />} title="Set up Lune first">Open Lune from the toolbar to create your wallet — it takes a minute.</EmptyState>}
          {view === 'locked' && <LockedPanel />}
          {view === 'chat' && <ChatPanel chat={chat} context={ask.context} onDismissContext={ask.dismiss} />}
          {view === 'settings' && <AgentSettings />}
        </motion.main>
      </AnimatePresence>
    </div>
  );
}
