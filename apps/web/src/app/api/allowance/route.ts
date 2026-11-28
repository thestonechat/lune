import { allowanceUpdateRequestSchema } from "@lune/core/contracts";
import { requestAllowance } from "@/server/approvals";
import { readBody, route } from "@/server/http";
import { requireSession } from "@/server/session";
import { readAllowance } from "@/server/wallet";

export const GET = route(async (request) => readAllowance((await requireSession(request)).userId));

export const PUT = route(async (request) => requestAllowance(await requireSession(request), await readBody(request, allowanceUpdateRequestSchema)));
