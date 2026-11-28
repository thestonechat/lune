import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "./cn";
import { press } from "./motion";

export type ButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-bg hover:opacity-90",
  accent: "bg-accent text-bg hover:bg-accent-strong",
  secondary: "bg-surface-2 text-ink border border-line hover:border-accent-deep",
  ghost: "text-accent hover:bg-accent-soft",
  danger: "bg-danger/12 text-danger border border-danger/30 hover:bg-danger/20",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-11 px-4 text-sm rounded-xl gap-1.5",
  md: "h-12 px-5 text-[15px] rounded-[14px] gap-2",
  lg: "h-14 px-6 text-base rounded-2xl gap-2.5",
};

export function buttonClass({ variant = "primary", size = "md", block = false }: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean } = {}) {
  return cn(
    "inline-flex select-none items-center justify-center font-medium transition-[opacity,background-color,border-color,transform] duration-150 disabled:opacity-45 disabled:active:scale-100",
    press,
    variants[variant],
    sizes[size],
    block && "w-full",
  );
}

type Style = { variant?: ButtonVariant; size?: ButtonSize; block?: boolean };

export function Button({ variant, size, block, className, type = "button", ...props }: ComponentProps<"button"> & Style) {
  return <button type={type} className={cn(buttonClass({ variant, size, block }), className)} {...props} />;
}

export function ButtonLink({ variant, size, block, className, ...props }: ComponentProps<typeof Link> & Style) {
  return <Link className={cn(buttonClass({ variant, size, block }), className)} {...props} />;
}
