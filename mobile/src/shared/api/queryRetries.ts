import { ApiClientError } from "./errors";

export const mobileQueryRetryLimit = 2;
const mobileQueryRetryDelayMaxMs = 30_000;

export function shouldRetryMobileQuery(failureCount: number, error: unknown) {
  return failureCount < mobileQueryRetryLimit && isRecoverableApiClientError(error);
}

export function mobileQueryRetryDelay(attemptIndex: number) {
  return Math.min(1000 * 2 ** attemptIndex, mobileQueryRetryDelayMaxMs);
}

function isRecoverableApiClientError(error: unknown) {
  return (
    error instanceof ApiClientError &&
    ((error.status === 0 &&
      (error.code === "network_error" || error.code === "request_timeout")) ||
      error.status === 408 ||
      error.status === 429 ||
      error.status >= 500)
  );
}
