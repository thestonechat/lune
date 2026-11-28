import { Fragment, type ReactNode } from 'react';
import { Citation } from './Citation';

type Source = { title: string; url: string };

const INLINE = /(\*\*[^*\n]+\*\*|\[\d{1,2}\])/g;
const BULLET = /^\s*[-*•]\s+/;

/** Minimal inline markdown: **bold** and [n] citations (linked once the sources card has arrived). */
function inline(text: string, sources: Source[] | undefined): ReactNode[] {
  return text.split(INLINE).map((token, i) => {
    const cite = /^\[(\d{1,2})\]$/.exec(token);
    if (cite) {
      const n = Number(cite[1]);
      return <Citation key={i} n={n} source={sources?.[n - 1]} className="mx-0.5 -translate-y-px" />;
    }
    if (token.length > 4 && token.startsWith('**') && token.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={i}>{token}</Fragment>;
  });
}

function Caret() {
  return <span aria-hidden className="ml-0.5 inline-block h-[1.05em] w-0.5 translate-y-[3px] animate-pulse rounded-full bg-accent" />;
}

/** Streaming answer text: paragraphs, bullet lists, citations, and a soft caret while it's being written. */
export function AssistantText({ text, sources, caret }: { text: string; sources?: Source[]; caret: boolean }) {
  const blocks = text.split(/\n{2,}/).filter((block, i, all) => block.trim() || i === all.length - 1);
  return (
    <div className="grid gap-2 text-[14px] leading-relaxed break-words text-ink">
      {blocks.map((block, i) => {
        const tail = caret && i === blocks.length - 1 ? <Caret /> : null;
        const lines = block.split('\n');
        if (lines.every((line) => BULLET.test(line))) {
          return (
            <ul key={i} className="grid list-disc gap-1 pl-5 marker:text-muted">
              {lines.map((line, j) => (
                <li key={j}>
                  {inline(line.replace(BULLET, ''), sources)}
                  {j === lines.length - 1 && tail}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="whitespace-pre-line">
            {inline(block, sources)}
            {tail}
          </p>
        );
      })}
    </div>
  );
}
