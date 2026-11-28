import type { ApiError as ApiErrorBody } from "@lune/core/contracts";

export type ApiErrorCode = ApiErrorBody["error"]["code"];

/** Every failed API call, real or mock, rejects with this (codes from `@lune/core/contracts`). */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const isApiError = (error: unknown, code: ApiErrorCode): error is ApiError => error instanceof ApiError && error.code === code;
