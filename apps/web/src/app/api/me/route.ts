import { route } from "@/server/http";
import { requireSession } from "@/server/session";
import { readMe } from "@/server/wallet";

export const GET = route(async (request) => readMe((await requireSession(request)).userId));
