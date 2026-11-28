import { pairingClaimRequestSchema } from "@lune/core/contracts";
import { ApiFailure, query, readBody, route } from "@/server/http";
import { claimOptions, claimPairing } from "@/server/pairing";

/** The phone has no session yet: the one-time code from the QR is what lets it in. */
export const GET = route(async (request) => {
  const code = query(request, "code");
  if (!code) throw new ApiFailure("invalid_request", "Missing code");
  return claimOptions(code);
});

export const POST = route(async (request) => claimPairing(await readBody(request, pairingClaimRequestSchema)));
