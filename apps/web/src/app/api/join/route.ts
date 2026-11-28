import { joinRequestSchema } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { createJoin } from "@/server/pairing";

/** "I already have Lune": the new device has no session yet. It sends its own key and gets a code to show. */
export const POST = route(async (request) => createJoin(await readBody(request, joinRequestSchema), request));
