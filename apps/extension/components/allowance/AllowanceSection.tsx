import { AllowanceCard } from '@lune/ui/chat';
import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@lune/ui/chat';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAllowance } from '@/hooks/useAllowance';
import { AllowanceSheet } from './AllowanceSheet';

/** The agent's daily limit (side panel → agent settings): the shared limit card, with an owner-signed "Change". */
export function AllowanceSection() {
  const { data: allowance, isPending } = useAllowance();
  const [editing, setEditing] = useState(false);
  const close = useCallback(() => setEditing(false), []);

  if (isPending) {
    return (
      <Card aria-busy="true" aria-label="Loading daily limit" className="grid grid-cols-1 gap-3">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-1.5 w-full" />
      </Card>
    );
  }

  return (
    <section aria-label="Agent's daily limit" className="grid min-w-0 grid-cols-1 gap-2">
      {allowance ? (
        <AllowanceCard allowance={allowance} />
      ) : (
        <Card>
          <p className="text-[15px] font-medium">No daily limit yet</p>
          <p className="mt-0.5 text-[13px] text-muted">Set one so Lune can pay on its own.</p>
        </Card>
      )}
      <Button variant="secondary" block onClick={() => setEditing(true)}>
        {allowance ? 'Change limit' : 'Set a limit'}
      </Button>
      <AllowanceSheet allowance={allowance ?? null} open={editing} onClose={close} />
    </section>
  );
}
