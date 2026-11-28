import { swapQuoteRequestSchema } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { requireSession } from "@/server/session";
import { quoteSwap } from "@/server/trading";

export const POST = route(async (request) => quoteSwap((await requireSession(request)).userId, await readBody(request, swapQuoteRequestSchema)));
