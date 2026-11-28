/**
 * Route-handler plumbing. A route file is `export const POST = route(async (request, params) => result)`:
 * the result is sent as JSON, and every failure becomes an `ApiError` (@lune/core/contracts) with the right status.
 */
import type { ApiError } from "@lune/core/contracts";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

type ErrorCode = ApiError["error"]["code"];

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  expired: 410,
  rate_limited: 429,
  internal: 500,
};

/** Throw this anywhere below a route to answer with that error. */
export class ApiFailure extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const failure = (code: ErrorCode, message: string) => Response.json({ error: { code, message } } satisfies ApiError, { status: STATUS[code] });

export function route<Params = Record<string, never>>(handler: (request: Request, params: Params) => Promise<unknown>) {
  return async (request: Request, context: { params: Promise<Params> }): Promise<Response> => {
    try {
      const result = await handler(request, await context.params);
      return result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
    } catch (error) {
      unstable_rethrow(error); // Next's own control-flow errors are not ours to answer
      if (error instanceof ApiFailure) return failure(error.code, error.message);
      if (error instanceof z.ZodError) return failure("invalid_request", z.prettifyError(error));
      console.error(`${request.method} ${new URL(request.url).pathname} failed`, error);
      return failure("internal", "Something went wrong");
    }
  };
}

/** The JSON body, validated against a contract schema. */
export async function readBody<Schema extends z.ZodType>(request: Request, schema: Schema): Promise<z.output<Schema>> {
  const body: unknown = await request.json().catch(() => {
    throw new ApiFailure("invalid_request", "The request body must be JSON");
  });
  return schema.parse(body);
}

/** One query-string value: `?status=pending`. */
export const query = (request: Request, name: string) => new URL(request.url).searchParams.get(name) ?? undefined;

/** Postgres timestamps → the ISO-8601 strings the contracts use. */
export const iso = (timestamp: string | Date) => new Date(timestamp).toISOString();
export const isoOrNull = (timestamp: string | null) => (timestamp ? iso(timestamp) : null);
export const fromNow = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();
