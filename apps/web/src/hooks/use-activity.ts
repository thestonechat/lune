"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { activityQueries } from "@/lib/queries";

/** Every page loaded so far, as one newest-first list; `fetchNextPage` loads older items while `hasNextPage`. */
export const useActivity = () => useInfiniteQuery({ ...activityQueries.list(), select: (data) => data.pages.flatMap((page) => page.items) });
/** Opens with the list's copy of the item when there is one, then revalidates. */
export const useActivityItem = (id: string) => useQuery(activityQueries.detail(useQueryClient(), id));
