import { Settings } from 'lucide-react';
import { OrbitMark, Wordmark } from '@/components/ui/Brand';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { useOpenSidePanel } from '@/hooks/useOpenSidePanel';
import { useRouter } from '../../router';

export function HomeHeader() {
  const push = useRouter((s) => s.push);
  const sidePanel = useOpenSidePanel();
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 px-4">
      <div className="flex flex-1 items-center gap-2 text-accent">
        <OrbitMark className="size-6" />
        <Wordmark className="text-[26px] text-ink" />
      </div>
      <Button variant="secondary" size="sm" onClick={sidePanel.open} disabled={!sidePanel.ready} icon={<OrbitMark className="size-4 text-accent" />}>
        Ask Lune
      </Button>
      <IconButton label="Settings" onClick={() => push({ name: 'settings' })} className="-mr-1.5">
        <Settings />
      </IconButton>
    </header>
  );
}
