import { getChat } from "@lune/agent";
import { route } from "@/server/http";
import { authenticate } from "../_lib";

/** GET /api/agent/conversation → ConversationSnapshot: the user's one conversation as events, and the cursor to stream from. */
export const GET = route(async (request) => getChat(await authenticate(request)));
