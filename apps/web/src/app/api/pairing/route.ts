import { route } from "@/server/http";
import { createPairing } from "@/server/pairing";
import { requireSession } from "@/server/session";

export const POST = route(async (request) => createPairing(await requireSession(request)));
