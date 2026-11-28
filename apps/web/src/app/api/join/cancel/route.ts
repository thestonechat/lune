import { joinCancelRequestSchema } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { cancelJoin } from "@/server/pairing";

/** The new device takes its request back: its join token is what lets it. */
export const POST = route(async (request) => cancelJoin((await readBody(request, joinCancelRequestSchema)).joinToken));
