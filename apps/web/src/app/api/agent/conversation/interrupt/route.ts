import { interruptConversation } from "@lune/agent";
import { route } from "@/server/http";
import { keepDriving, ownChat } from "../../_lib";

export const maxDuration = 300;

/** POST /api/agent/conversation/interrupt → { interrupted }. The stop button. */
export const POST = route(async (request) => {
  const conversationId = await ownChat(request);
  const interrupted = await interruptConversation(conversationId);
  // Brings a run whose driver died to a clean "interrupted" end, and starts on messages that were waiting.
  keepDriving(conversationId);
  return { interrupted };
});
