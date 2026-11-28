import { sendMessage, sendMessageRequestSchema } from "@lune/agent";
import { ApiFailure, readBody, route } from "@/server/http";
import { authenticate, keepDriving } from "../_lib";

export const maxDuration = 300;

/** POST /api/agent/messages — SendMessageRequest → SendMessageResponse. Starts a run or joins the one in flight. */
export const POST = route(async (request) => {
  const userId = await authenticate(request);
  const sent = await sendMessage(userId, await readBody(request, sendMessageRequestSchema));
  if (sent === null) throw new ApiFailure("not_found", "No such recording");
  keepDriving(sent.conversationId);
  return sent;
});
