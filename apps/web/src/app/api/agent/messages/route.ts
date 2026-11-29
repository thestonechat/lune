import { sendMessage, sendMessageRequestSchema } from "@lune/agent";
import { ApiFailure, readBody, route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { authenticate, keepDriving } from "../_lib";

export const maxDuration = 300;
/** Every message costs model calls, and a session is all it takes to send one: far more than anyone types, far less than a script would send. */
const PER_MINUTE = 30;
const PER_DAY = 500;
const SLOW_DOWN = "That's more messages than Lune can keep up with. Give it a moment and try again.";

/** POST /api/agent/messages — SendMessageRequest → SendMessageResponse. Starts a run or joins the one in flight. */
export const POST = route(async (request) => {
  const userId = await authenticate(request);
  const [message] = await Promise.all([
    readBody(request, sendMessageRequestSchema),
    rateLimit(`agent:message:minute:${userId}`, PER_MINUTE, 60, SLOW_DOWN),
    rateLimit(`agent:message:day:${userId}`, PER_DAY, 86_400, SLOW_DOWN),
  ]);
  const sent = await sendMessage(userId, message);
  if (sent === null) throw new ApiFailure("not_found", "No such recording");
  keepDriving(sent.conversationId);
  return sent;
});
