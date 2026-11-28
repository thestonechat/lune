import { joinCodeSchema } from "@lune/core/contracts";
import { route } from "@/server/http";
import { rejectJoin } from "@/server/pairing";
import { requireSession } from "@/server/session";

export const POST = route<{ code: string }>(async (request, { code }) => rejectJoin(await requireSession(request), joinCodeSchema.parse(code)));
