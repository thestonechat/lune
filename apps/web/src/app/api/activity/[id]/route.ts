import { idSchema } from "@lune/core/contracts";
import { readActivityItem } from "@/server/activity";
import { route } from "@/server/http";
import { requireSession } from "@/server/session";

export const GET = route<{ id: string }>(async (request, { id }) => readActivityItem((await requireSession(request)).userId, idSchema.parse(id)));
