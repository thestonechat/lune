import { idSchema } from "@lune/core/contracts";
import { rejectApproval } from "@/server/approvals";
import { route } from "@/server/http";
import { requireSession } from "@/server/session";

export const POST = route<{ id: string }>(async (request, { id }) => rejectApproval((await requireSession(request)).userId, idSchema.parse(id)));
