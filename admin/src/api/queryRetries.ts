import { ApiError } from "./client";

export const adminQueryRetryLimit = 1;
const adminQueryRetryDelayMaxMs = 10_000;

export function shouldRetryAdminQuery(failureCount: number, error: unknown) {
  return failureCount < adminQueryRetryLimit && isRecoverableAdminApiError(error);
}

export function adminQueryRetryDelay(attemptIndex: number) {
  return Math.min(1000 * 2 ** attemptIndex, adminQueryRetryDelayMaxMs);
}

function isRecoverableAdminApiError(error: unknown) {
  return (
    error instanceof ApiError &&
    ((error.status === 0 &&
      (error.code === "network_error" || error.code === "request_timeout")) ||
      error.status === 408 ||
      error.status === 429 ||
      error.status >= 500)
  );
}
