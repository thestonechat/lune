import { saveContactRequestSchema } from "@lune/core/contracts";
import { listContacts, saveContact } from "@/server/contacts";
import { readBody, route } from "@/server/http";
import { requireSession } from "@/server/session";

export const GET = route(async (request) => listContacts((await requireSession(request)).userId));

export const POST = route(async (request) => saveContact(await requireSession(request), await readBody(request, saveContactRequestSchema)));
