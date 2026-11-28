import { readActivity } from "@/server/activity";
import { query, route } from "@/server/http";
import { requireSession } from "@/server/session";

export const GET = route(async (request) => readActivity((await requireSession(request)).userId, query(request, "cursor")));
