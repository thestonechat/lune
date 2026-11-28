import { cn } from "@/components/ui/cn";
import { Eyebrow } from "@/components/ui/card";

/** Address split into the shared edges (what fools people) and the middle (where it differs). */
function SplitAddress({ address, prefix, suffix, suspect }: { address: string; prefix: number; suffix: number; suspect: boolean }) {
  const edge = "rounded-[4px] bg-warn/20 px-0.5 font-semibold text-ink";
  return (
    <p className="font-mono text-[15px] leading-relaxed tracking-tight break-all">
      <span className={edge}>{address.slice(0, prefix)}</span>
      <span className={cn(suspect ? "font-semibold text-danger underline decoration-danger/70 decoration-wavy underline-offset-4" : "text-muted")}>
        {address.slice(prefix, address.length - suffix)}
      </span>
      <span className={edge}>{address.slice(address.length - suffix)}</span>
    </p>
  );
}

/** Side-by-side (stacked) comparison of a pasted address and the saved one it imitates. */
export function AddressCompare({ pasted, saved, savedName, prefix, suffix }: { pasted: string; saved: string; savedName: string; prefix: number; suffix: number }) {
  return (
    <div className="space-y-3 rounded-xl border border-danger/30 bg-bg/40 p-3.5">
      <div>
        <Eyebrow className="text-danger">You pasted</Eyebrow>
        <SplitAddress address={pasted} prefix={prefix} suffix={suffix} suspect />
      </div>
      <div>
        <Eyebrow>{savedName} · saved</Eyebrow>
        <SplitAddress address={saved} prefix={prefix} suffix={suffix} suspect={false} />
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2.5 text-[13px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-3.5 w-5 rounded-[4px] bg-warn/20" />
          Same first {prefix} and last {suffix}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="font-mono text-danger underline decoration-wavy underline-offset-2">abc</span>
          Different in the middle
        </span>
      </p>
    </div>
  );
}
