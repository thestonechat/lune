import { route } from "@/server/http";
import { loginOptions } from "@/server/webauthn";

export const POST = route(async () => ({ options: await loginOptions() }));
