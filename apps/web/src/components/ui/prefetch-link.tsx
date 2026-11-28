"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import type { ComponentProps } from "react";
import { prefetchRoute } from "@/lib/prefetch";

/** next/link that also warms the destination's data on intent (hover, touch, focus), so the screen opens filled. */
export function PrefetchLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const qc = useQueryClient();
  const prefetch = () => prefetchRoute(qc, href);
  return <Link href={href} onPointerEnter={prefetch} onTouchStart={prefetch} onFocus={prefetch} {...props} />;
}
