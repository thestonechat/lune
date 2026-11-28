import { route } from "@/server/http";
import { requireSession } from "@/server/session";
import { readOverview } from "@/server/wallet";

export const GET = route(async (request) => readOverview((await requireSession(request)).userId));
