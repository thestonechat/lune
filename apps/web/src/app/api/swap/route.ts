import { swapRequestSchema } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { requireSession } from "@/server/session";
import { requestSwap } from "@/server/trading";

export const POST = route(async (request) => requestSwap(await requireSession(request), await readBody(request, swapRequestSchema)));
