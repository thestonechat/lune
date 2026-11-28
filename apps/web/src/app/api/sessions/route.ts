import { route } from "@/server/http";
import { listSessions, requireSession } from "@/server/session";

export const GET = route(async (request) => listSessions((await requireSession(request)).userId));
