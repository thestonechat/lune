import { sendRequestSchema } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { requestSend } from "@/server/send";
import { requireSession } from "@/server/session";

export const POST = route(async (request) => requestSend(await requireSession(request), await readBody(request, sendRequestSchema)));
