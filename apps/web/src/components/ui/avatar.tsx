import { cn } from "./cn";
import { LuneMark } from "./lune-mark";

const tones = {
  accent: "bg-accent-soft text-accent",
  ok: "bg-ok/15 text-ok",
  warn: "bg-warn/15 text-warn",
  danger: "bg-danger/15 text-danger",
  muted: "bg-surface-2 text-muted",
};

export type AvatarTone = keyof typeof tones;

export function Avatar({ name, tone = "accent", size = 40, className, children }: { name?: string; tone?: AvatarTone; size?: number; className?: string; children?: React.ReactNode }) {
  const initials = name
    ?.split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold", tones[tone], className)}
    >
      {children ?? initials}
    </span>
  );
}

export function LuneAvatar({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <Avatar size={size} className={className}>
      <LuneMark className="size-[70%]" />
    </Avatar>
  );
}
