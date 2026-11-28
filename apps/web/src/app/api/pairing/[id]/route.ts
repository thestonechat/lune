import { idSchema } from "@lune/core/contracts";
import { route } from "@/server/http";
import { readPairing } from "@/server/pairing";
import { requireSession } from "@/server/session";

export const GET = route<{ id: string }>(async (request, { id }) => readPairing((await requireSession(request)).userId, idSchema.parse(id)));
