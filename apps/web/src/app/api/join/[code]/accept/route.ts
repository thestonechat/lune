import { joinAcceptRequestSchema, joinCodeSchema } from "@lune/core/contracts";
import { route } from "@/server/http";
import { acceptJoin } from "@/server/pairing";
import { requireSession } from "@/server/session";

/** The body may be left out: `{ signer }` asks for the sign request along with the approval. */
export const POST = route<{ code: string }>(async (request, { code }) => {
  const input = joinAcceptRequestSchema.parse(await request.json().catch(() => ({})));
  return acceptJoin(await requireSession(request), joinCodeSchema.parse(code), input);
});
