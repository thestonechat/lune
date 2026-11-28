import { route } from "@/server/http";
import { requireSession } from "@/server/session";
import { listSwapTokens } from "@/server/trading";

export const GET = route(async (request) => listSwapTokens((await requireSession(request)).userId));
