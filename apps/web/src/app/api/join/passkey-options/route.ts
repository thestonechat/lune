import { joinPasskeyOptionsRequestSchema, type JoinPasskeyOptions } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { registrationOptions } from "@/server/webauthn";

export const POST = route(async (request): Promise<JoinPasskeyOptions> => {
  const { displayName } = await readBody(request, joinPasskeyOptionsRequestSchema);
  return { options: await registrationOptions("add_device", displayName) };
});
