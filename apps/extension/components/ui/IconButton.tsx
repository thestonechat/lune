import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: icon-only buttons need an accessible name. */
  label: string;
  children: ReactNode;
  tone?: 'default' | 'accent';
}

export function IconButton({ label, children, tone = 'default', className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'relative inline-flex size-9 shrink-0 items-center justify-center rounded-xl transition-[background-color,color,transform] duration-150 active:scale-90 disabled:opacity-45 disabled:active:scale-100 motion-reduce:active:scale-100 [&_svg]:size-[18px]',
        tone === 'accent' ? 'bg-accent-soft text-accent hover:text-accent-strong' : 'text-muted hover:bg-surface-2 hover:text-ink',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
