import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';

interface StepLayoutProps {
  children: ReactNode;
  /** The step's single primary action (and anything quieter next to it). */
  footer?: ReactNode;
  /** When set, the step is a form: Enter submits it. */
  onSubmit?: () => void;
  className?: string;
}

/** One onboarding step: scrollable body + pinned footer. */
export function StepLayout({ children, footer, onSubmit, className }: StepLayoutProps) {
  const body = (
    <>
      <div className={cn('scrollbar-thin flex-1 overflow-y-auto px-5 pb-4', className)}>{children}</div>
      {footer && <div className="grid shrink-0 grid-cols-1 gap-2 px-5 pt-2 pb-5">{footer}</div>}
    </>
  );
  if (!onSubmit) return <div className="flex h-full flex-col">{body}</div>;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form noValidate onSubmit={submit} className="flex h-full flex-col">
      {body}
    </form>
  );
}

interface StepHeadingProps {
  title: ReactNode;
  children?: ReactNode;
  /** Move focus here when the step appears (steps without an autofocused input), so screen readers announce it. */
  focusOnMount?: boolean;
}

export function StepHeading({ title, children, focusOnMount = false }: StepHeadingProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnMount) ref.current?.focus({ preventScroll: true });
  }, [focusOnMount]);
  return (
    <div className="grid grid-cols-1 gap-1.5 pt-1 pb-5">
      <h2 ref={ref} tabIndex={-1} className="font-display text-[30px] leading-[1.1] tracking-[-0.01em] outline-none">
        {title}
      </h2>
      {children && <p className="text-[13px] leading-relaxed text-muted">{children}</p>}
    </div>
  );
}
