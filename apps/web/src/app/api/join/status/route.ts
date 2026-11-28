import { ApiFailure, query, route } from "@/server/http";
import { claimStatus } from "@/server/pairing";

/** The new device's poll: its join token is what lets it in. */
export const GET = route(async (request) => {
  const joinToken = query(request, "joinToken");
  if (!joinToken) throw new ApiFailure("invalid_request", "Missing joinToken");
  return claimStatus(joinToken, request);
});
