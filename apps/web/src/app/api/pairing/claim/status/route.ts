import { ApiFailure, query, route } from "@/server/http";
import { claimStatus } from "@/server/pairing";

export const GET = route(async (request) => {
  const claimToken = query(request, "claimToken");
  if (!claimToken) throw new ApiFailure("invalid_request", "Missing claimToken");
  return claimStatus(claimToken, request);
});
