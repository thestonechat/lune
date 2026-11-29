import { approvalSubmitRequestSchema, idSchema } from "@lune/core/contracts";
import { submitApproval } from "@/server/approvals";
import { readBody, route } from "@/server/http";
import { requireSession } from "@/server/session";

/** Sends the owner's transaction and waits for the network to confirm it, which can take a minute or two. */
export const maxDuration = 300;

export const POST = route<{ id: string }>(async (request, { id }) => {
  const { userId } = await requireSession(request);
  return submitApproval(userId, idSchema.parse(id), (await readBody(request, approvalSubmitRequestSchema)).signature);
});
