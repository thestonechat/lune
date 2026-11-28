import { approvalStatusSchema } from "@lune/core/contracts";
import { listApprovals } from "@/server/approvals";
import { query, route } from "@/server/http";
import { requireSession } from "@/server/session";

export const GET = route(async (request) => listApprovals((await requireSession(request)).userId, approvalStatusSchema.optional().parse(query(request, "status"))));
