import { joinCodeSchema } from "@lune/core/contracts";
import { route } from "@/server/http";
import { readJoin } from "@/server/pairing";
import { requireSession } from "@/server/session";

export const GET = route<{ code: string }>(async (request, { code }) => readJoin(await requireSession(request), joinCodeSchema.parse(code)));
