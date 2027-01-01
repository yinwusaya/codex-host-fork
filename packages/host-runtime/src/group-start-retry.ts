import { DelegationControlError } from "./delegation-types.js";

const NON_RETRYABLE_START_ERROR_CODES = new Set([
  "THREAD_NOT_FOUND",
  "INVALID_ARGUMENT",
  "FORBIDDEN",
  "ROLE_NOT_FOUND",
  "UNSUPPORTED",
  "CONFLICT",
]);
const NON_RETRYABLE_EXTERNAL_THREAD_ERROR_CODES = new Set([
  -32602, // Invalid request or parameters
  -32070, // External Harness is unavailable
  -32077, // Authentication, configuration, rate limit, quota, or CLI unavailable
  -32079, // External Native Session not found
  -32080, // External Fork Checkpoint not found
]);

export function isRetryableStartTurnError(error: unknown, claimed: boolean): boolean {
  if (error instanceof DelegationControlError) {
    if (NON_RETRYABLE_START_ERROR_CODES.has(error.code)) return false;
    if (error.details?.peerOffline === true) return false;
    const externalThreadCode = error.details?.externalThreadCode;
    if (
      typeof externalThreadCode === "number" &&
      NON_RETRYABLE_EXTERNAL_THREAD_ERROR_CODES.has(externalThreadCode)
    )
      return false;
    // Once claimWake() has crossed the send boundary, only retry when the backend explicitly
    // rejected the Turn before starting it (never re-send outcome-unknown submissions).
    return !claimed || error.details?.notStarted === true;
  }
  if (claimed) return false;
  if (error instanceof Error && error.message === "Group roster exceeds the context budget") {
    return false;
  }
  return true;
}
