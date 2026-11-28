"use client";

import { useParams } from "next/navigation";
import { useState } from "react";

/**
 * A dynamic route segment ([id], [code]), read from the URL in the browser so opening the route never waits on a
 * server render. Taken once at mount: Next keeps the screens you left mounted but hidden, and by then the URL
 * belongs to another screen.
 */
export function useRouteParam(name: string): string {
  const [value] = useState(useParams<Record<string, string>>()[name]);
  return value;
}
