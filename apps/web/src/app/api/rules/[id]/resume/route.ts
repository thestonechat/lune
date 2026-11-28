import { idSchema } from "@lune/core/contracts";
import { route } from "@/server/http";
import { setRuleStatus } from "@/server/rules";
import { ownerSurface, requireSession } from "@/server/session";

export const POST = route<{ id: string }>(async (request, { id }) => {
  const session = await requireSession(request);
  ownerSurface(session);
  return setRuleStatus(session.userId, idSchema.parse(id), "resume");
});
