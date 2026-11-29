"use client";

import { useRouter } from "next/navigation";
import { Fragment, type ReactNode } from "react";

/**
 * A flow that starts over on every visit. Cache components keep hidden routes alive (state and mutations included),
 * so a finished flow would come back finished: opened by a push or replace it mounts fresh; back/forward restores it.
 */
export function Fresh({ children }: { children: ReactNode }) {
  return <Fragment key={useRouter().bfcacheId}>{children}</Fragment>;
}
