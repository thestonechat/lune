import { cn } from '@/components/ui/cn';

const SIZES = { sm: 'size-9 text-[15px]', lg: 'size-14 text-[26px]' } as const;

/** Initial in an accent-soft circle — contacts have no photos, so the first letter in serif carries identity. */
export function ContactAvatar({ name, size = 'sm', className }: { name: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span aria-hidden className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-display leading-none text-accent', SIZES[size], className)}>
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}
