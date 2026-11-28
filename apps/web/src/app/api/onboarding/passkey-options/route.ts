import { passkeyOptionsRequestSchema, type PasskeyOptionsResponse } from "@lune/core/contracts";
import { readBody, route } from "@/server/http";
import { defaultToken, toToken } from "@/server/wallet";
import { registrationOptions } from "@/server/webauthn";

export const POST = route(async (request): Promise<PasskeyOptionsResponse> => {
  const { displayName } = await readBody(request, passkeyOptionsRequestSchema);
  return { options: await registrationOptions("register", displayName), token: toToken(await defaultToken()) };
});
