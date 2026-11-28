import { historyRangeSchema } from "@lune/core/contracts";
import { query, route } from "@/server/http";
import { readTokenHistory } from "@/server/market-history";
import { requireSession } from "@/server/session";

export const GET = route<{ mint: string }>(async (request, { mint }) => {
  await requireSession(request);
  return readTokenHistory(mint, historyRangeSchema.default("1d").parse(query(request, "range")));
});
