import { approvalPrepareRequestSchema, idSchema } from "@lune/core/contracts";
import { prepareApproval } from "@/server/approvals";
import { readBody, route } from "@/server/http";
import { requireSession } from "@/server/session";

export const POST = route<{ id: string }>(async (request, { id }) => {
  const { userId } = await requireSession(request);
  return prepareApproval(userId, idSchema.parse(id), (await readBody(request, approvalPrepareRequestSchema)).signer);
});
