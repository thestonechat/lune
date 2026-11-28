import { suggestNameRequestSchema, type SuggestNameResponse } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { suggestNewName } from "@/server/name-suggest";
import { rateLimit } from "@/server/rate-limit";
import { requireSession } from "@/server/session";

export const POST = route(async (request): Promise<SuggestNameResponse> => {
  const { userId } = await requireSession(request);
  const [context] = await Promise.all([readBody(request, suggestNameRequestSchema), rateLimit(`suggest-name:${userId}`, 120, 600)]);
  return { name: await suggestNewName(userId, context) };
});
