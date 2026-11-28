import { passkeyLoginRequestSchema } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { passkeyLogin } from "@/server/onboarding";

export const POST = route(async (request) => passkeyLogin((await readBody(request, passkeyLoginRequestSchema)).assertion, request));
