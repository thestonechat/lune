/**
 * Small, dependency-free password strength estimate for onboarding feedback. Not a security boundary: the vault
 * enforces the minimum length; this only nudges people towards something they won't regret.
 */

/** Mirrors MIN_PASSWORD_LENGTH in lib/vault/vault.ts (background-only module with storage side effects, so not imported here). */
export const MIN_PASSWORD_LENGTH = 8;

export const STRENGTH_LEVELS = ['weak', 'fair', 'good', 'strong'] as const;
export type StrengthLevel = (typeof STRENGTH_LEVELS)[number];

export interface PasswordStrength {
  level: StrengthLevel;
  /** One short sentence: what to do next, or why it is good. */
  tip: string;
}

const COMMON = ['password', 'passw0rd', 'qwerty', 'letmein', 'iloveyou', 'admin', 'welcome', 'monkey', 'dragon', 'abc123', '123456', '111111', 'lune', 'solana', 'wallet', 'bitcoin'];

function characterClasses(password: string): number {
  return [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((re) => re.test(password)).length;
}

/** Runs like "1234", "abcd", "dcba". */
function hasSequence(password: string, run = 4): boolean {
  const codes = [...password.toLowerCase()].map((c) => c.charCodeAt(0));
  for (let i = 0; i + run <= codes.length; i++) {
    const step = codes[i + 1]! - codes[i]!;
    if (Math.abs(step) !== 1) continue;
    if (codes.slice(i, i + run).every((code, j) => j === 0 || code - codes[i + j - 1]! === step)) return true;
  }
  return false;
}

export function scorePassword(password: string): PasswordStrength {
  if (password.length < MIN_PASSWORD_LENGTH) return { level: 'weak', tip: `Use at least ${MIN_PASSWORD_LENGTH} characters.` };

  const lower = password.toLowerCase();
  const common = COMMON.some((word) => lower.includes(word));
  const patterned = /(.)\1{2,}/.test(password) || hasSequence(password);

  let points = 1 + (password.length >= 12 ? 1 : 0) + (password.length >= 16 ? 1 : 0) + (characterClasses(password) - 1);
  if (common) points -= 2;
  if (patterned) points -= 1;

  if (points <= 2) {
    const tip = common ? 'Avoid common words like “password”.' : patterned ? 'Avoid runs like 1234 or aaa.' : 'Make it longer, or mix in numbers and symbols.';
    return { level: 'weak', tip };
  }
  if (points === 3) return { level: 'fair', tip: 'Longer is stronger — a short phrase works well.' };
  if (points === 4) return { level: 'good', tip: 'Good. A few more characters makes it strong.' };
  return { level: 'strong', tip: 'Strong password.' };
}
