import type { Contact } from '@lune/core/contracts';
import { useQuery } from '@tanstack/react-query';
import { BookUser, Search, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { useDeferredValue, useMemo, useState } from 'react';
import { Callout } from '@/components/ui/Callout';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { api } from '@/lib/api/client';
import { fadeUp, stagger } from '@/lib/motion';
import { queries } from '@/lib/queries';
import { useRouter } from '../router';
import { ContactRow, ContactRowSkeleton } from './contacts/ContactRow';

const LIST = 'overflow-hidden rounded-card border border-line bg-surface divide-y divide-line';

function matches(contact: Contact, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [contact.name, ...contact.aliases, ...contact.addresses.map((a) => a.address)].some((text) => text.toLowerCase().includes(q));
}

export function ContactsScreen() {
  const { back, push } = useRouter();
  const contacts = useQuery(queries.contacts(api));
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search);
  const visible = useMemo(() => (contacts.data ?? []).filter((c) => matches(c, query)), [contacts.data, query]);
  const hasContacts = !!contacts.data?.length;

  return (
    <>
      <ScreenHeader title="Contacts" onBack={back} />
      <div className="scrollbar-thin grid flex-1 grid-cols-1 content-start gap-3 overflow-y-auto px-4 pb-6">
        <div className="flex gap-3 rounded-card border border-accent/20 bg-gradient-to-b from-accent-soft to-surface p-4">
          <ShieldCheck className="mt-px size-5 shrink-0 text-accent" aria-hidden />
          <p className="min-w-0 text-[14px] leading-snug text-pretty">Lune only pays people you've saved.</p>
        </div>

        {hasContacts && (
          <label className="flex h-11 min-w-0 items-center gap-2.5 rounded-xl border border-line bg-surface-2 px-3.5 transition-colors focus-within:border-accent">
            <Search className="size-4 shrink-0 text-muted" aria-hidden />
            <span className="sr-only">Search contacts</span>
            <input
              type="search"
              placeholder="Search name or address"
              autoComplete="off"
              spellCheck={false}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted/70"
            />
          </label>
        )}

        {contacts.isPending ? (
          <div className={LIST} role="status" aria-label="Loading contacts">
            {[0, 1, 2].map((i) => (
              <ContactRowSkeleton key={i} />
            ))}
          </div>
        ) : contacts.isError ? (
          <Callout tone="danger" title="Couldn't load your contacts">
            {contacts.error.message}
          </Callout>
        ) : !hasContacts ? (
          <EmptyState icon={<BookUser />} title="No contacts yet">
            Select any Solana address on a web page to save it.
          </EmptyState>
        ) : visible.length === 0 ? (
          <EmptyState icon={<Search />} title="No one matches">
            <span className="[overflow-wrap:anywhere]">Nothing for “{query.trim()}”.</span>
          </EmptyState>
        ) : (
          <motion.ul className={LIST} variants={stagger} initial="hidden" animate="show" aria-label="Saved contacts">
            {visible.map((contact) => (
              <motion.li key={contact.id} variants={fadeUp}>
                <ContactRow contact={contact} onOpen={() => push({ name: 'contact', id: contact.id })} />
              </motion.li>
            ))}
          </motion.ul>
        )}
      </div>
    </>
  );
}
