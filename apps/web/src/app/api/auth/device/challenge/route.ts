import { deviceChallengeRequestSchema } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { deviceChallenge } from "@/server/onboarding";

export const POST = route(async (request) => {
  await readBody(request, deviceChallengeRequestSchema);
  return deviceChallenge();
});
