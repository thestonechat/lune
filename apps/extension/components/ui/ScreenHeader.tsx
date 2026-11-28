import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from './IconButton';

export function ScreenHeader({ title, onBack, actions }: { title: ReactNode; onBack?: () => void; actions?: ReactNode }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-1 px-3">
      {onBack && (
        <IconButton label="Back" onClick={onBack}>
          <ChevronLeft />
        </IconButton>
      )}
      <h1 className={onBack ? 'flex-1 truncate text-[15px] font-semibold' : 'flex-1 truncate pl-1 text-[15px] font-semibold'}>{title}</h1>
      {actions}
    </header>
  );
}
