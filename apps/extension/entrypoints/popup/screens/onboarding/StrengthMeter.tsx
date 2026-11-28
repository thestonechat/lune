import { cn } from '@/components/ui/cn';
import { STRENGTH_LEVELS, type PasswordStrength } from './passwordStrength';

const FILL: Record<PasswordStrength['level'], string> = { weak: 'bg-danger', fair: 'bg-warn', good: 'bg-accent', strong: 'bg-ok' };
const TEXT: Record<PasswordStrength['level'], string> = { weak: 'text-danger', fair: 'text-warn', good: 'text-accent', strong: 'text-ok' };
const LABEL: Record<PasswordStrength['level'], string> = { weak: 'Weak', fair: 'Fair', good: 'Good', strong: 'Strong' };

/**
 * Four-segment strength meter + label + tip. Inline elements only, so it can sit inside a field's hint paragraph
 * (and be read through the input's aria-describedby). The label is text, never color alone.
 */
export function StrengthMeter({ strength }: { strength: PasswordStrength }) {
  const filled = STRENGTH_LEVELS.indexOf(strength.level) + 1;
  return (
    <span className="grid grid-cols-1 gap-1.5 pt-0.5">
      <span className="grid grid-cols-4 gap-1" aria-hidden>
        {STRENGTH_LEVELS.map((level, i) => (
          <span key={level} className={cn('h-1 rounded-full transition-colors duration-200', i < filled ? FILL[strength.level] : 'bg-line')} />
        ))}
      </span>
      <span aria-live="polite">
        <span className={cn('font-medium', TEXT[strength.level])}>{LABEL[strength.level]}</span>
        <span className="text-muted"> · {strength.tip}</span>
      </span>
    </span>
  );
}
