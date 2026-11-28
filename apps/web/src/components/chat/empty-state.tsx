import { LuneMark } from "@/components/ui/lune-mark";
import { Suggestions, starterPrompts } from "./suggestions";

export function EmptyState({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex min-h-full flex-col justify-end pb-2">
      <div className="mb-8 flex flex-col items-center text-center">
        <span className="relative inline-flex size-20 items-center justify-center rounded-full bg-gradient-to-b from-accent-soft to-surface text-accent ring-1 ring-accent/20">
          <LuneMark className="size-12" />
        </span>
        <h2 className="mt-5 font-display text-[34px] leading-none">Ask Lune</h2>
        <p className="mt-2.5 max-w-72 text-[15px] leading-relaxed text-muted text-pretty">
          Explains your money and the market. Only pays people you’ve saved, within a daily limit the blockchain enforces.
        </p>
      </div>
      <Suggestions prompts={starterPrompts} onPick={onPick} />
    </div>
  );
}
