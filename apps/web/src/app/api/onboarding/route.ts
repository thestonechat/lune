import { onboardingRequestSchema } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { onboard } from "@/server/onboarding";

export const POST = route(async (request) => onboard(await readBody(request, onboardingRequestSchema), request));
