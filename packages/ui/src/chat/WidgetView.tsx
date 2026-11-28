"use client";

import type { Widget } from "@lune/agent/client";
import type { Approval } from "@lune/core/contracts";
import { Component, type ComponentType, type ReactNode } from "react";
import { AllowanceCard } from "./AllowanceCard";
import { NewsWidget, SourcesWidget } from "./NewsWidgets";
import { PriceChartWidget } from "./PriceChartWidget";
import { SimulationWidget, SwapQuoteWidget } from "./SimulationWidgets";
import { TokenWidget } from "./TokenWidget";
import { BlockedWidget, type TxLink, TxResultWidget } from "./TxCards";
import { PortfolioWidget, RuleWidget } from "./WalletWidgets";

/** The parts of a widget that depend on the app: its approval flow and its activity screen. */
export interface WidgetAdapters {
  /** "Needs your OK": each app signs differently (passkey page vs. password sheet). */
  Approval: ComponentType<{ approval: Approval }>;
  /** Link from a transaction card to the app's activity detail. */
  TxLink?: TxLink;
}

/** One malformed widget must never take the whole conversation down. */
class WidgetBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (this.state.failed) return <p className="text-[14px] text-muted">Couldn&apos;t show this card.</p>;
    return this.props.children;
  }
}

function Body({ widget, adapters }: { widget: Widget; adapters: WidgetAdapters }) {
  switch (widget.type) {
    case "price_chart":
      return <PriceChartWidget widget={widget} />;
    case "token":
      return <TokenWidget widget={widget} />;
    case "news":
      return <NewsWidget widget={widget} />;
    case "sources":
      return <SourcesWidget widget={widget} />;
    case "portfolio":
      return <PortfolioWidget portfolio={widget.portfolio} />;
    case "allowance":
      return <AllowanceCard allowance={widget.allowance} />;
    case "swap_quote":
      return <SwapQuoteWidget widget={widget} />;
    case "simulation":
      return <SimulationWidget widget={widget} />;
    case "tx_result":
      return <TxResultWidget widget={widget} TxLink={adapters.TxLink} />;
    case "blocked":
      return <BlockedWidget widget={widget} />;
    case "approval_request":
      return <adapters.Approval approval={widget.approval} />;
    case "rule":
      return <RuleWidget rule={widget.rule} />;
  }
}

/** Every @lune/agent widget, rendered the same way in the PWA and the extension. */
export function WidgetView({ widget, adapters }: { widget: Widget; adapters: WidgetAdapters }) {
  return (
    <WidgetBoundary>
      {/* Rises in as it arrives. Backwards fill only: a lingering transform would trap the approval's fixed sheet. */}
      <div className="motion-safe:animate-rise">
        <Body widget={widget} adapters={adapters} />
      </div>
    </WidgetBoundary>
  );
}
