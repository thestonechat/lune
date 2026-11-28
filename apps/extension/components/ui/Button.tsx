import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';
import { Spinner } from './Spinner';

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-bg hover:bg-ink/90',
  accent: 'bg-accent text-bg hover:bg-accent-strong',
  secondary: 'bg-surface-2 text-ink border border-line hover:border-accent/50',
  ghost: 'text-accent hover:text-accent-strong hover:bg-accent-soft',
  danger: 'bg-danger/12 text-danger border border-danger/30 hover:bg-danger/18',
};

const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-[10px]',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-5 text-[15px] gap-2 rounded-card',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
}

/** Button look for non-button elements too (e.g. an explorer `<a>`). */
export function buttonClass({ variant = 'primary', size = 'md', block }: { variant?: Variant; size?: Size; block?: boolean } = {}): string {
  return cn(
    'inline-flex select-none items-center justify-center font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] disabled:opacity-45 disabled:active:scale-100 motion-reduce:active:scale-100',
    VARIANTS[variant],
    SIZES[size],
    block && 'w-full',
  );
}

export function Button({ variant = 'primary', size = 'md', loading = false, icon, block, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={cn(buttonClass({ variant, size, block }), className)} {...rest}>
      {loading ? <Spinner className="size-4" /> : icon}
      {children}
    </button>
  );
}
