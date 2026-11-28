import { idSchema } from "@lune/core/contracts";
import { route } from "@/server/http";
import { requireSession, revokeSession } from "@/server/session";

export const DELETE = route<{ id: string }>(async (request, { id }) => revokeSession((await requireSession(request)).userId, idSchema.parse(id)));
