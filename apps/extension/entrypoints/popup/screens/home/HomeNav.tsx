import { BookUser, Inbox, Smartphone, type LucideIcon } from 'lucide-react';
import { CountBadge } from '@/components/ui/Badge';
import { useRouter, type Route } from '../../router';

interface NavItem {
  label: string;
  icon: LucideIcon;
  route: Route;
  count?: number;
}

/** Bottom row of destinations. Home itself is implied (it is the root). */
export function HomeNav({ pendingCount }: { pendingCount: number }) {
  const push = useRouter((s) => s.push);
  const items: NavItem[] = [
    { label: 'Contacts', icon: BookUser, route: { name: 'contacts' } },
    { label: 'Approvals', icon: Inbox, route: { name: 'approvals' }, count: pendingCount },
    { label: 'Add to phone', icon: Smartphone, route: { name: 'pairing' } },
  ];
  return (
    <nav aria-label="Wallet" className="shrink-0 border-t border-line bg-surface/85 px-2 pt-1 pb-1.5 backdrop-blur">
      <ul className="grid grid-cols-3">
        {items.map(({ label, icon: Icon, route, count = 0 }) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => push(route)}
              aria-label={count > 0 ? `${label}, ${count} waiting for your OK` : undefined}
              className="flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-xl text-[12px] text-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-2 hover:text-ink active:scale-95 motion-reduce:active:scale-100"
            >
              <span className="relative">
                <Icon aria-hidden className="size-[18px]" />
                {count > 0 && (
                  <span className="absolute -top-1.5 left-3">
                    <CountBadge count={count} label="waiting for your OK" />
                  </span>
                )}
              </span>
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
