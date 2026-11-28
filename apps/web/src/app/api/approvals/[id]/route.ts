import { idSchema } from "@lune/core/contracts";
import { readApproval } from "@/server/approvals";
import { route } from "@/server/http";
import { requireSession } from "@/server/session";

export const GET = route<{ id: string }>(async (request, { id }) => readApproval((await requireSession(request)).userId, idSchema.parse(id)));
