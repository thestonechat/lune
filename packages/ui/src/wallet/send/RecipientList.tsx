import type { Contact, Counterparty, LookalikeCheck } from "@lune/core/contracts";
import { isSolanaAddress } from "@lune/core/types";
import { ChevronDown, ChevronRight, Wallet } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn, shortAddress } from "../../chat/format";
import { stagger } from "../../chat/primitives";
import { addressWarnings, WarningRows } from "./AddressWarnings";
import { contactRecipient, findContact, looksLikeAddress, matchContacts, sendableAddresses } from "./draft";

interface RecipientListProps {
  query: string;
  /** Recently paid, newest first (`recentRecipients`). */
  recents: Counterparty[];
  contacts: Contact[];
  /** The server's lookalike verdict for a typed address; undefined while it loads or if it failed. */
  check: LookalikeCheck | undefined;
  checking: boolean;
  /** The typed address was never paid. */
  firstTime: boolean;
  onPick: (recipient: Counterparty) => void;
  compact?: boolean;
}

/** Recents and contacts under the recipient field; a typed address becomes a "new address" row with its warnings. */
export function RecipientList({ query, recents, contacts, check, checking, firstTime, onPick, compact = false }: RecipientListProps) {
  const q = query.trim();

  if (isSolanaAddress(q)) {
    const match = check?.verdict === "known" ? check.matches.find((m) => m.contact) : undefined;
    const known = findContact(contacts, q) ?? (match?.contact ? { address: q, name: match.contact.name, contactId: match.contact.id } : null);
    if (known)
      return (
        <Section title="Contact">
          <PersonRow recipient={known} onPick={onPick} compact={compact} index={0} />
        </Section>
      );
    const warnings = addressWarnings(check, firstTime);
    return (
      <div className="space-y-3">
        <Section title="New address">
          <Row
            index={0}
            compact={compact}
            avatar={<AddressAvatar compact={compact} danger={check?.verdict === "lookalike"} />}
            title={<span className="font-mono text-[0.92em]">{shortAddress(q, 6)}</span>}
            subtitle={checking ? "Checking…" : check?.verdict === "lookalike" ? "Not your contact" : "Tap to continue"}
            onClick={() => onPick({ address: q, name: null, contactId: null })}
            disabled={checking}
          />
        </Section>
        <WarningRows warnings={warnings} compact={compact} />
      </div>
    );
  }

  const matches = matchContacts(contacts, q);
  const recentHits = q ? recents.filter((r) => !r.contactId && r.address.toLowerCase().startsWith(q.toLowerCase())) : recents;
  const notAddress = q.length >= 24 && !q.includes(" ") && (looksLikeAddress(q) || /^[\w.:/?=&-]+$/.test(q));

  if (!q && !recents.length && !contacts.length) return <Hint compact={compact}>Paste an address to send to anyone.</Hint>;
  if (q && !matches.length && !recentHits.length) return <Hint compact={compact}>{notAddress ? "That isn't a Solana address." : `No contacts match “${q}”.`}</Hint>;

  return (
    <div className={compact ? "space-y-4" : "space-y-5"}>
      {recentHits.length > 0 && (
        <Section title="Recents">
          {recentHits.map((r, i) => (
            <PersonRow key={r.address} recipient={r} onPick={onPick} compact={compact} index={i} />
          ))}
        </Section>
      )}
      {matches.length > 0 && (
        <Section title="Contacts">
          {matches.map((c, i) => (
            <ContactRow key={c.id} contact={c} onPick={onPick} compact={compact} index={recentHits.length + i} />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-1 px-2 text-[13px] font-medium text-muted">{title}</h2>
      <ul className="-mx-0.5">{children}</ul>
    </section>
  );
}

function Hint({ children, compact }: { children: ReactNode; compact: boolean }) {
  return <p className={cn("px-2 pt-2 text-muted motion-safe:animate-wallet-rise", compact ? "text-[13px]" : "text-[14px]")}>{children}</p>;
}

/** A saved contact: one address = one tap; several = they fold out underneath. */
function ContactRow({ contact, onPick, compact, index }: { contact: Contact; onPick: (r: Counterparty) => void; compact: boolean; index: number }) {
  const [open, setOpen] = useState(false);
  const addresses = sendableAddresses(contact);
  const [first] = addresses;
  if (!first) return null;
  if (addresses.length === 1) return <PersonRow recipient={contactRecipient(contact, first)} onPick={onPick} compact={compact} index={index} />;
  return (
    <>
      <Row
        index={index}
        compact={compact}
        avatar={<Initial name={contact.name} compact={compact} />}
        title={contact.name}
        subtitle={`${addresses.length} addresses`}
        onClick={() => setOpen((o) => !o)}
        expanded={open}
      />
      {open &&
        addresses.map((a, i) => (
          <Row
            key={a.id}
            index={i}
            compact={compact}
            nested
            title={a.label ?? `Address ${i + 1}`}
            subtitle={<span className="font-mono">{shortAddress(a.address, 6)}</span>}
            onClick={() => onPick(contactRecipient(contact, a))}
          />
        ))}
    </>
  );
}

function PersonRow({ recipient, onPick, compact, index }: { recipient: Counterparty; onPick: (r: Counterparty) => void; compact: boolean; index: number }) {
  return (
    <Row
      index={index}
      compact={compact}
      avatar={recipient.name ? <Initial name={recipient.name} compact={compact} /> : <AddressAvatar compact={compact} />}
      title={recipient.name ?? <span className="font-mono text-[0.92em]">{shortAddress(recipient.address, 6)}</span>}
      subtitle={<span className="font-mono">{recipient.name ? shortAddress(recipient.address) : "Not saved"}</span>}
      onClick={() => onPick(recipient)}
    />
  );
}

function Row({
  avatar,
  title,
  subtitle,
  onClick,
  index,
  compact,
  nested = false,
  expanded,
  disabled,
}: {
  avatar?: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
  onClick: () => void;
  index: number;
  compact: boolean;
  nested?: boolean;
  expanded?: boolean;
  disabled?: boolean;
}) {
  const Chevron = expanded === undefined ? ChevronRight : ChevronDown;
  return (
    <li className="motion-safe:animate-wallet-rise" style={stagger(index)}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-expanded={expanded}
        className={cn(
          "group flex w-full items-center gap-3 rounded-2xl text-left transition-[background-color,transform] duration-150 hover:bg-surface-2 active:scale-[0.985] disabled:opacity-60 motion-reduce:active:scale-100",
          compact ? "px-2 py-2" : "px-2 py-2.5",
          nested && (compact ? "pl-12" : "pl-14"),
        )}
      >
        {avatar}
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate font-medium text-ink", compact ? "text-[14px]" : "text-[16px]")}>{title}</span>
          <span className={cn("block truncate text-muted", compact ? "text-[12px]" : "text-[13px]")}>{subtitle}</span>
        </span>
        <Chevron aria-hidden className={cn("size-4 shrink-0 text-muted transition-transform", expanded === undefined ? "group-hover:translate-x-0.5" : expanded && "rotate-180")} />
      </button>
    </li>
  );
}

function Initial({ name, compact }: { name: string; compact: boolean }) {
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-display leading-none text-accent", compact ? "size-9 text-[17px]" : "size-11 text-[20px]")}>
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

function AddressAvatar({ compact, danger = false }: { compact: boolean; danger?: boolean }) {
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center rounded-full", danger ? "bg-danger/12 text-danger" : "bg-surface-2 text-muted", compact ? "size-9" : "size-11")}>
      <Wallet className={compact ? "size-4" : "size-[18px]"} />
    </span>
  );
}
