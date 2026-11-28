import { ScanSearch } from "lucide-react";
import type { Simulation } from "@/lib/api/types";
import { BalanceChanges } from "@/components/money/balance-changes";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";

/** The chain's answer, not the AI's claim. */
export function SimulationCard({ simulation }: { simulation: Simulation }) {
  return (
    <Card className="p-4">
      <p className="flex items-center gap-1.5 text-[14px] font-medium">
        <ScanSearch className="size-4 shrink-0 text-accent" aria-hidden />
        Simulated on Solana
      </p>
      <div className="mt-3">
        {simulation.ok ? (
          simulation.changes.length ? (
            <BalanceChanges changes={simulation.changes} />
          ) : (
            <p className="text-[15px] text-muted">No balance changes.</p>
          )
        ) : (
          <Notice tone="danger" title="Solana would reject this" />
        )}
      </div>
    </Card>
  );
}
