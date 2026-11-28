import { deviceLoginRequestSchema } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { deviceLogin } from "@/server/onboarding";

export const POST = route(async (request) => deviceLogin(await readBody(request, deviceLoginRequestSchema), request));
