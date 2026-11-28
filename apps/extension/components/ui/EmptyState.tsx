import type { ReactNode } from 'react';

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid grid-cols-1 justify-items-center gap-1.5 px-6 py-10 text-center">
      {icon && <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-surface-2 text-muted [&_svg]:size-5">{icon}</div>}
      <p className="font-display text-[24px] leading-tight text-balance break-words">{title}</p>
      {children && <p className="max-w-[30ch] text-[14px] text-pretty break-words text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
