import { route } from "@/server/http";
import { listRuleRuns } from "@/server/rules";
import { requireSession } from "@/server/session";

export const GET = route(async (request) => listRuleRuns((await requireSession(request)).userId));
