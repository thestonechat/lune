import { route } from "@/server/http";
import { listRules } from "@/server/rules";
import { requireSession } from "@/server/session";

export const GET = route(async (request) => listRules((await requireSession(request)).userId));
