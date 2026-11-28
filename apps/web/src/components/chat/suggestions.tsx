import { cn } from "@/components/ui/cn";

export const starterPrompts = [
  "Why did SOL dump this morning?",
  "Send Nika 20 for the logo",
  "Buy $40 of SOL",
  "DCA $10 into SOL daily",
  "How am I doing?",
  "Is BONK safe?",
  "Read this article and tell me what's happening with SOL: https://cryptodaily-news.xyz/sol-validator-exploit",
  "Send 20 to 9XeVq4Wn7TzK2bRm8LpC5sYd3HfJ6gUa1oNi9EvMtR7x",
];

export function Suggestions({ prompts, onPick, className }: { prompts: string[]; onPick: (text: string) => void; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-2", className)} aria-label="Suggestions">
      {prompts.map((p) => (
        <li key={p} className="max-w-full">
          <button
            type="button"
            onClick={() => onPick(p)}
            className="inline-flex min-h-11 max-w-full items-center rounded-full border border-line bg-surface px-4 text-left text-[14px] text-ink transition-colors hover:border-accent-deep active:bg-surface-2"
          >
            <span className="truncate">{p}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
