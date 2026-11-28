import { idSchema } from "@lune/core/contracts";
import { removeContactAddress } from "@/server/contacts";
import { route } from "@/server/http";
import { requireSession } from "@/server/session";

export const DELETE = route<{ id: string }>(async (request, { id }) => removeContactAddress(await requireSession(request), idSchema.parse(id)));
