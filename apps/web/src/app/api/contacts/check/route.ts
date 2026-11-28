import { lookalikeCheckRequestSchema } from "@lune/core/contracts";
import { checkAddress } from "@/server/contacts";
import { readBody, route } from "@/server/http";
import { requireSession } from "@/server/session";

export const POST = route(async (request) => {
  const { userId } = await requireSession(request);
  return checkAddress(userId, (await readBody(request, lookalikeCheckRequestSchema)).address);
});
