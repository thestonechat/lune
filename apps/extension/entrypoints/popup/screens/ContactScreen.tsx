import type { Contact, ContactAddress } from '@lune/core/contracts';
import { useQuery } from '@tanstack/react-query';
import { UserX } from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { OrbitMark } from '@/components/ui/Brand';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { Card } from '@lune/ui/chat';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { ContactAvatar } from '@/components/wallet/ContactAvatar';
import { useAllowance } from '@/hooks/useAllowance';
import { api } from '@/lib/api/client';
import { formatDate, formatMoney } from '@/lib/format';
import { fadeUp, stagger } from '@/lib/motion';
import { queries } from '@/lib/queries';
import { useRouter } from '../router';
import { ContactAddressCard } from './contacts/ContactAddressCard';
import { RemoveAddressSheet } from './contacts/RemoveAddressSheet';

function Hero({ contact }: { contact: Contact }) {
  return (
    <motion.div variants={fadeUp} className="grid grid-cols-1 justify-items-center gap-2 pt-2 pb-5 text-center">
      <ContactAvatar name={contact.name} size="lg" />
      <h2 className="mt-1 w-full font-display text-[30px] leading-[1.1] tracking-[-0.01em] text-balance break-words">{contact.name}</h2>
      {contact.notes && <p className="max-w-[32ch] text-[13px] text-pretty break-words text-muted">{contact.notes}</p>}
    </motion.div>
  );
}

/** Saved + payable = Lune may pay them without asking, within the agent's daily limit. */
function TrustCard({ name }: { name: string }) {
  const allowance = useAllowance().data;
  if (!allowance) return null;
  return (
    <motion.div variants={fadeUp} className="flex gap-3 rounded-card border border-accent/20 bg-gradient-to-b from-accent-soft to-surface p-4">
      <OrbitMark className="mt-px size-5 shrink-0 text-accent" />
      <p className="min-w-0 text-[14px] leading-snug text-pretty break-words">
        Lune can pay {name} without asking, up to {formatMoney({ token: allowance.token, amount: allowance.periodLimit })} a day.
      </p>
    </motion.div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-[14px]">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right break-words">{children}</dd>
    </div>
  );
}

function HeroSkeleton() {
  return (
    <div className="grid grid-cols-1 justify-items-center gap-3 pt-2 pb-6" role="status" aria-label="Loading contact">
      <Skeleton className="size-14 rounded-full" />
      <Skeleton className="h-8 w-36" />
      <Skeleton className="mt-4 h-16 w-full rounded-card" />
      <Skeleton className="h-32 w-full rounded-card" />
    </div>
  );
}

export function ContactScreen({ id }: { id: string }) {
  const back = useRouter((s) => s.back);
  const contacts = useQuery(queries.contacts(api));
  const contact = contacts.data?.find((c) => c.id === id);
  const [removing, setRemoving] = useState<ContactAddress | null>(null);
  const closeSheet = useCallback(() => setRemoving(null), []);

  // Its last address was removed (here or elsewhere) → the contact is gone; return to the list.
  const seen = useRef(false);
  useEffect(() => {
    if (contact) seen.current = true;
    else if (seen.current && contacts.isSuccess) back();
  }, [contact, contacts.isSuccess, back]);

  let body;
  if (contacts.isPending) body = <HeroSkeleton />;
  else if (contacts.isError)
    body = (
      <Callout tone="danger" title="Couldn't load this contact">
        {contacts.error.message}
      </Callout>
    );
  else if (!contact)
    body = (
      <EmptyState icon={<UserX />} title="Contact not found" action={<Button variant="secondary" onClick={back}>Back to contacts</Button>}>
        It may have been removed.
      </EmptyState>
    );
  else
    body = (
      <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-1 gap-3">
        <Hero contact={contact} />
        {contact.addresses.some((a) => a.allowlist === 'active') && <TrustCard name={contact.name} />}
        <motion.ul variants={stagger} className="grid grid-cols-1 gap-3" aria-label={contact.addresses.length === 1 ? 'Address' : 'Addresses'}>
          {contact.addresses.map((address) => (
            <motion.li key={address.id} variants={fadeUp}>
              <ContactAddressCard address={address} onRemove={() => setRemoving(address)} />
            </motion.li>
          ))}
        </motion.ul>
        <motion.div variants={fadeUp}>
          <Card className="py-1.5">
            <dl className="divide-y divide-line">
              <Detail label="Saved">{formatDate(contact.createdAt)}</Detail>
              {contact.aliases.length > 0 && (
                <Detail label="Also known as">{contact.aliases.join(', ')}</Detail>
              )}
            </dl>
          </Card>
        </motion.div>
      </motion.div>
    );

  return (
    <>
      <ScreenHeader title="Contact" onBack={back} />
      <div className="scrollbar-thin flex-1 overflow-y-auto px-4 pb-6">{body}</div>
      <RemoveAddressSheet address={removing} contactName={contact?.name ?? ''} onClose={closeSheet} />
    </>
  );
}
