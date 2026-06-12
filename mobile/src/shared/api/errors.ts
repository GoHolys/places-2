const MAX_API_ERROR_MESSAGE_LENGTH = 300;
const MAX_API_ERROR_CODE_LENGTH = 80;
const CLIENT_ERROR_FALLBACK_MESSAGE = "Request failed.";
const CLIENT_ERROR_FALLBACK_CODE = "client_error";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(
    message: string,
    status: number,
    code: string
  ) {
    super(normalizeClientErrorMessage(message));
    this.status = normalizeClientErrorStatus(status);
    this.code = normalizeClientErrorCode(code);
  }
}

function normalizeClientErrorMessage(value: string) {
  const normalized = value
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized
    ? normalized.slice(0, MAX_API_ERROR_MESSAGE_LENGTH)
    : CLIENT_ERROR_FALLBACK_MESSAGE;
}

function normalizeClientErrorCode(value: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, MAX_API_ERROR_CODE_LENGTH);
  return /^[a-z][a-z0-9_]*$/.test(normalized) ? normalized : CLIENT_ERROR_FALLBACK_CODE;
}

function normalizeClientErrorStatus(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 599 ? value : 0;
}
