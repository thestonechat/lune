import { Info } from "lucide-react";
import type { ReactNode } from "react";
import type { ApprovalPayload } from "@/lib/api/types";
import { ruleSummary } from "@/lib/describe";
import { formatEvery, formatMoney, shortAddress, toNumber } from "@/lib/format";
import { AddressText } from "@/components/ui/address";
import { Card } from "@/components/ui/card";
import { DetailList, DetailRow } from "@/components/ui/detail-list";
import { Notice } from "@/components/ui/notice";

const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono text-[14px] tabular-nums">{children}</span>;

const Address = ({ address }: { address: string }) => (
  <DetailRow label="Address" stacked>
    <AddressText address={address} full copyable className="text-[14px] leading-relaxed" />
  </DetailRow>
);

/** The exact thing being signed, per payload kind. */
export function ApprovalDetails({ payload: p }: { payload: ApprovalPayload }) {
  switch (p.kind) {
    case "payment":
      return (
        <Card>
          <DetailList>
            <DetailRow label="To">{p.to.name ?? <span className="text-danger">Unknown address</span>}</DetailRow>
            <Address address={p.to.address} />
            {p.memo && <DetailRow label="Memo">{p.memo}</DetailRow>}
          </DetailList>
        </Card>
      );
    case "swap": {
      const rate = toNumber(p.sell.amount, p.sell.token) / toNumber(p.buy.amount, p.buy.token);
      return (
        <Card>
          <DetailList>
            <DetailRow label="You send">
              <Mono>{formatMoney(p.sell)}</Mono>
            </DetailRow>
            <DetailRow label="You receive">
              <Mono>≈ {formatMoney(p.buy)}</Mono>
            </DetailRow>
            <DetailRow label="Rate">
              <Mono>
                1 {p.buy.token.symbol} ≈ {rate.toFixed(2)} {p.sell.token.symbol}
              </Mono>
            </DetailRow>
            <DetailRow label="Price impact">
              <Mono>{p.priceImpactPct.toFixed(2)}%</Mono>
            </DetailRow>
            <DetailRow label="Route">{p.route}</DetailRow>
          </DetailList>
        </Card>
      );
    }
    case "create_rule":
      return (
        <div className="space-y-2.5">
          <Card>
            <DetailList>
              <DetailRow label="Rule">{p.name}</DetailRow>
              <DetailRow label="What it does" stacked>
                {ruleSummary(p)}
              </DetailRow>
            </DetailList>
          </Card>
          <Notice tone="info" title="Runs on its own within the agent's daily limit">
            Pause or delete it any time.
          </Notice>
        </div>
      );
    case "update_allowance": {
      const fmt = (amount: string) => `${toNumber(amount, p.token).toLocaleString("en-US")} ${p.token.symbol}`;
      return (
        <Card>
          <DetailList>
            <DetailRow label="Limit">
              <Mono>
                {p.previousPeriodLimit ? <span className="text-muted line-through">{fmt(p.previousPeriodLimit)}</span> : "none"} → {fmt(p.periodLimit)}
              </Mono>
            </DetailRow>
            <DetailRow label="Resets">{formatEvery(p.periodSeconds)}</DetailRow>
          </DetailList>
        </Card>
      );
    }
    case "add_contact_address":
      return (
        <Card>
          <DetailList>
            <DetailRow label="Name">{p.contactName}</DetailRow>
            <Address address={p.address} />
            <DetailRow label="Source">
              {p.sourceUrl ? (
                <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="text-accent underline-offset-2 hover:underline">
                  {new URL(p.sourceUrl).hostname}
                </a>
              ) : (
                "Added by hand"
              )}
            </DetailRow>
          </DetailList>
          <p className="flex items-start gap-2 border-t border-line px-4 py-3 text-[14px] text-muted">
            <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            Once saved, Lune can pay this address within its daily limit.
          </p>
        </Card>
      );
    case "remove_contact_address":
      return (
        <Card>
          <DetailList>
            <DetailRow label="Name">{p.contactName}</DetailRow>
            <Address address={p.address} />
          </DetailList>
        </Card>
      );
    case "add_signer":
      return (
        <Card>
          <DetailList>
            <DetailRow label="Device">{p.label}</DetailRow>
            <DetailRow label="Type">{p.signerKind === "owner_passkey" ? "Passkey (Face ID)" : "Browser key"}</DetailRow>
            <DetailRow label="Key">
              <Mono>{shortAddress(p.publicKey, 6)}</Mono>
            </DetailRow>
          </DetailList>
        </Card>
      );
    case "remove_signer":
      return (
        <Card>
          <DetailList>
            <DetailRow label="Device">{p.label ?? "Unnamed device"}</DetailRow>
          </DetailList>
        </Card>
      );
  }
}
