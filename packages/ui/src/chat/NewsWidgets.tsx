"use client";

import type { WidgetOf } from "@lune/agent/client";
import { useState } from "react";
import { cn, hostnameOf } from "./format";
import { stagger } from "./primitives";

type NewsItem = WidgetOf<"news">["items"][number];
type SourceItem = WidgetOf<"sources">["items"][number];


/** An <img> that disappears when the image can't load, so a dead link never shows a broken icon. */
function SafeImage({ src, className }: { src: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <img src={src} alt="" aria-hidden loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={className} />;
}

/** The publisher's logo, or its initial when there is none. */
function SourceLogo({ name, iconUrl }: { name: string; iconUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  if (iconUrl && !failed)
    return <img src={iconUrl} alt="" aria-hidden referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-4 shrink-0 rounded-[4px] bg-surface-2 object-cover" />;
  return (
    <span aria-hidden className="inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] bg-accent-soft font-mono text-[10px] leading-none font-medium text-accent uppercase">
      {name.charAt(0)}
    </span>
  );
}

const publisherOf = (item: SourceItem) => item.publisher ?? hostnameOf(item.url);

/** Where a market claim comes from: one quiet line per source, title then publisher. */
export function SourcesWidget({ widget }: { widget: WidgetOf<"sources"> }) {
  return (
    <ul aria-label="Sources" className="-my-1">
      {widget.items.map((item, i) => (
        <li key={item.url + item.title} className="motion-safe:animate-rise" style={stagger(i)}>
          <a href={item.url} target="_blank" rel="noreferrer noopener" className="group flex min-h-8 items-center gap-2 text-[14px]">
            <SourceLogo name={publisherOf(item)} iconUrl={item.sourceIconUrl ?? null} />
            <span className="min-w-0 truncate text-ink/85 group-hover:text-accent">{item.title}</span>
            <span className="shrink-0 text-[13px] text-muted">{publisherOf(item)}</span>
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function ArticleCard({ item }: { item: NewsItem }) {
  const image = item.imageUrl;
  const publisher = publisherOf(item);
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noreferrer noopener"
      className="group flex gap-3 rounded-card border border-line bg-surface p-3 transition-colors hover:border-accent-deep"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
          <SourceLogo name={publisher} iconUrl={item.sourceIconUrl ?? null} />
          <span className="truncate">{publisher}</span>
        </span>
        <span className={cn("text-[15px] leading-snug font-medium group-hover:text-accent", image ? "line-clamp-3" : "line-clamp-2")}>{item.title}</span>
      </span>
      {image && <SafeImage src={image} className="size-[76px] shrink-0 rounded-lg bg-surface-2 object-cover" />}
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

/** One card per article: publisher with its logo, the headline, and a thumbnail when there is one. */
export function NewsWidget({ widget }: { widget: WidgetOf<"news"> }) {
  return (
    <ul aria-label={widget.topic ? `News about ${widget.topic}` : "News"} className="space-y-2">
      {widget.items.map((item, i) => (
        <li key={item.url + item.title} className="motion-safe:animate-rise" style={stagger(i)}>
          <ArticleCard item={item} />
        </li>
      ))}
    </ul>
  );
}
