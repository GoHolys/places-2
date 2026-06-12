import { z } from "zod";

const MAX_JSON_RESPONSE_CHARS = 1_000_000;
const MAX_JSON_REQUEST_CHARS = 500_000;
const MAX_API_ERROR_MESSAGE_LENGTH = 300;
const MAX_API_ERROR_CODE_LENGTH = 80;
const CLIENT_ERROR_FALLBACK_MESSAGE = "Request failed.";
const CLIENT_ERROR_FALLBACK_CODE = "client_error";
const REQUEST_TIMEOUT_MS = 20_000;
const DEFAULT_LOCAL_API_BASE_URL = "http://localhost:8000";

export const adminAccessTokenKey = "admin_access_token";
export const adminRefreshTokenKey = "admin_refresh_token";

const maxJwtLength = 4096;
const adminAuthExpiredEvent = "admin-auth-expired";
const authTokenSchema = z
  .string()
  .min(32)
  .max(maxJwtLength)
  .refine((value) => value === value.trim() && !/\s/.test(value));

const tokenResponseSchema = z.object({
  access_token: authTokenSchema,
  refresh_token: authTokenSchema,
  token_type: z.literal("bearer"),
  user: z.object({}).passthrough()
}).strict();

type ApiRequestOptions = {
  authenticated?: boolean;
  body?: unknown;
  headers?: Record<string, string>;
  method?: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
};

type ResolveApiBaseUrlInput = {
  configuredBaseUrl: string | null | undefined;
  environment: string | null | undefined;
  productionBuild: boolean;
};

let refreshPromise: Promise<string | null> | null = null;
let fatalUtf8DecoderSupported: boolean | null = null;
let fatalUtf8DecoderConstructor: typeof TextDecoder | undefined;

export class ApiError extends Error {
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

export function resolveApiBaseUrlFromEnvironment({
  configuredBaseUrl,
  environment,
  productionBuild
}: ResolveApiBaseUrlInput) {
  const normalizedEnvironment = (environment ?? "local").trim().toLowerCase();
  const configured = configuredBaseUrl?.trim() || DEFAULT_LOCAL_API_BASE_URL;
  const parsed = parseConfiguredApiBaseUrl(configured);
  const localEnvironment = normalizedEnvironment === "local" || normalizedEnvironment === "test";
  if (productionBuild && !localEnvironment && !isPublicHttpsUrl(parsed)) {
    throw new ApiError("Admin API URL must be a public HTTPS URL.", 0, "invalid_api_url");
  }
  if (!localEnvironment && parsed.protocol !== "https:") {
    throw new ApiError("Admin API URL must use HTTPS.", 0, "invalid_api_url");
  }
  return parsed.toString().replace(/\/$/, "");
}

export function shouldClearTokensAfterRefreshFailure(status: number) {
  return status === 401 || status === 403;
}

export function apiUrlForPath(path: string) {
  if (!isSafeRelativePath(path)) {
    throw new ApiError("API path must be a relative application path.", 0, "invalid_api_path");
  }
  return `${apiBaseUrl()}${path}`;
}

export function parseApiErrorEnvelope(payload: unknown) {
  const parsed = errorSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

export function parseJsonResponseText(text: string) {
  if (!text || text.length > MAX_JSON_RESPONSE_CHARS) {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function parseJsonResponseBytes(bytes: ArrayBuffer) {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_JSON_RESPONSE_CHARS) {
    return undefined;
  }
  try {
    const text = decodeUtf8ResponseBytes(bytes);
    return parseJsonResponseText(text);
  } catch {
    return undefined;
  }
}

export function decodeUtf8ResponseBytes(bytes: ArrayBuffer) {
  if (hasFatalUtf8Decoder()) {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }
  return decodeUtf8ResponseBytesFallback(bytes);
}

function hasFatalUtf8Decoder() {
  const decoderConstructor = typeof TextDecoder === "function" ? TextDecoder : undefined;
  if (
    fatalUtf8DecoderSupported !== null &&
    fatalUtf8DecoderConstructor === decoderConstructor
  ) {
    return fatalUtf8DecoderSupported;
  }
  fatalUtf8DecoderConstructor = decoderConstructor;
  if (!decoderConstructor) {
    fatalUtf8DecoderSupported = false;
    return fatalUtf8DecoderSupported;
  }
  try {
    const decoder = new decoderConstructor("utf-8", { fatal: true });
    try {
      decoder.decode(new Uint8Array([0xc0, 0x80]));
      fatalUtf8DecoderSupported = false;
    } catch {
      fatalUtf8DecoderSupported = true;
    }
  } catch {
    fatalUtf8DecoderSupported = false;
  }
  return fatalUtf8DecoderSupported;
}

function decodeUtf8ResponseBytesFallback(bytes: ArrayBuffer) {
  const view = new Uint8Array(bytes);
  let text = "";
  for (let index = 0; index < view.length; ) {
    const first = view[index];
    if (first === undefined) {
      throw new Error("invalid_utf8");
    }
    if (first <= 0x7f) {
      text += String.fromCharCode(first);
      index += 1;
      continue;
    }

    const sequence = utf8Sequence(first);
    if (index + sequence.trailingBytes >= view.length) {
      throw new Error("invalid_utf8");
    }
    let codePoint = sequence.codePoint;
    for (let offset = 1; offset <= sequence.trailingBytes; offset += 1) {
      const next = view[index + offset];
      if (next === undefined || (next & 0xc0) !== 0x80) {
        throw new Error("invalid_utf8");
      }
      codePoint = (codePoint << 6) | (next & 0x3f);
    }
    if (
      codePoint < sequence.minimumCodePoint ||
      codePoint > 0x10ffff ||
      (codePoint >= 0xd800 && codePoint <= 0xdfff)
    ) {
      throw new Error("invalid_utf8");
    }
    text += String.fromCodePoint(codePoint);
    index += sequence.trailingBytes + 1;
  }
  return text;
}

function utf8Sequence(first: number) {
  if (first >= 0xc2 && first <= 0xdf) {
    return { codePoint: first & 0x1f, minimumCodePoint: 0x80, trailingBytes: 1 };
  }
  if (first >= 0xe0 && first <= 0xef) {
    return { codePoint: first & 0x0f, minimumCodePoint: 0x800, trailingBytes: 2 };
  }
  if (first >= 0xf0 && first <= 0xf4) {
    return { codePoint: first & 0x07, minimumCodePoint: 0x10000, trailingBytes: 3 };
  }
  throw new Error("invalid_utf8");
}

export function hasOversizedJsonResponseLength(headers: Pick<Headers, "get">) {
  const raw = headers.get("content-length");
  const normalized = raw?.trim() ?? "";
  if (!/^\d+$/.test(normalized)) {
    return false;
  }
  return Number(normalized) > MAX_JSON_RESPONSE_CHARS;
}

export function hasJsonResponseContentType(headers: Pick<Headers, "get">) {
  const contentType = headers.get("content-type");
  if (!contentType) {
    return false;
  }
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return mediaType === "application/json" || mediaType.endsWith("+json");
}

export function serializeJsonRequestBody(body: unknown) {
  if (body === undefined) {
    return undefined;
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(body);
  } catch {
    throw new ApiError("Request body could not be serialized.", 0, "invalid_request_body");
  }
  if (serialized.length > MAX_JSON_REQUEST_CHARS) {
    throw new ApiError("Request body is too large.", 0, "request_body_too_large");
  }
  return serialized;
}

export function safeStoredAuthToken(value: unknown) {
  const parsed = authTokenSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function getStoredAdminAccessToken(
  storage: Pick<Storage, "getItem" | "removeItem"> | null = resolveAdminTokenStorage()
) {
  if (!storage) {
    return null;
  }
  return readStoredAdminToken(adminAccessTokenKey, storage);
}

export function getStoredAdminRefreshToken(
  storage: Pick<Storage, "getItem" | "removeItem"> | null = resolveAdminTokenStorage()
) {
  if (!storage) {
    return null;
  }
  return readStoredAdminToken(adminRefreshTokenKey, storage);
}

export function hasStoredAdminAccessToken(
  storage: Pick<Storage, "getItem" | "removeItem"> | null = resolveAdminTokenStorage()
) {
  if (!storage) {
    return false;
  }
  const accessToken = readStoredAdminToken(adminAccessTokenKey, storage);
  const refreshToken = readStoredAdminToken(adminRefreshTokenKey, storage);
  if (!accessToken || !refreshToken) {
    clearStoredAdminTokens(storage);
    return false;
  }
  return true;
}

export function storeAdminTokens(
  {
    accessToken,
    refreshToken
  }: {
    accessToken: string;
    refreshToken: string;
  },
  storage: Pick<Storage, "removeItem" | "setItem"> | null = resolveAdminTokenStorage()
) {
  if (!storage) {
    throw new ApiError("Admin session could not be stored.", 0, "admin_storage_unavailable");
  }
  if (!safeStoredAuthToken(accessToken) || !safeStoredAuthToken(refreshToken)) {
    clearStoredAdminTokens(storage);
    throw new ApiError("Invalid admin session.", 0, "invalid_admin_session");
  }
  const storedAccessToken = writeAdminStorageItem(adminAccessTokenKey, accessToken, storage);
  const storedRefreshToken =
    storedAccessToken && writeAdminStorageItem(adminRefreshTokenKey, refreshToken, storage);
  if (!storedAccessToken || !storedRefreshToken) {
    clearStoredAdminTokens(storage);
    throw new ApiError("Admin session could not be stored.", 0, "admin_storage_unavailable");
  }
}

export function clearStoredAdminTokens(
  storage: Pick<Storage, "removeItem"> | null = resolveAdminTokenStorage()
) {
  if (!storage) {
    return;
  }
  removeAdminStorageItem(adminAccessTokenKey, storage);
  removeAdminStorageItem(adminRefreshTokenKey, storage);
}

export function clearAdminSession() {
  clearStoredAdminTokens();
  dispatchAdminAuthExpiredEvent();
}

export function subscribeToAdminAuthExpired(listener: () => void) {
  try {
    window.addEventListener(adminAuthExpiredEvent, listener);
  } catch {
    return () => undefined;
  }
  return () => {
    try {
      window.removeEventListener(adminAuthExpiredEvent, listener);
    } catch {
      // Browser event cleanup can fail during teardown in restricted contexts.
    }
  };
}

export async function apiRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: ApiRequestOptions = {}
) {
  return apiRequestWithRefresh(path, schema, options, false);
}

async function apiRequestWithRefresh<T>(
  path: string,
  schema: z.ZodType<T>,
  options: ApiRequestOptions,
  retryingAfterRefresh: boolean
) {
  const response = await performRequest(path, options);
  if (
    response.status === 401 &&
    options.authenticated !== false &&
    !retryingAfterRefresh
  ) {
    const refreshedAccessToken = await refreshAccessToken();
    if (refreshedAccessToken) {
      return apiRequestWithRefresh(path, schema, options, true);
    }
  }
  return parseApiResponse(response, schema);
}

async function performRequest(path: string, options: ApiRequestOptions) {
  const accessToken =
    options.authenticated === false ? null : getStoredAdminAccessToken();
  if (options.authenticated !== false && !accessToken) {
    clearAdminSession();
    throw new ApiError("Admin authentication is required.", 401, "admin_required");
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...options.headers
  };
  const body = serializeJsonRequestBody(options.body);
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  return fetchWithTimeout(apiUrlForPath(path), {
    body,
    headers,
    method: options.method ?? (body === undefined ? "GET" : "POST")
  });
}

async function fetchWithTimeout(url: string, init: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, redirect: "manual", signal: controller.signal });
  } catch (caught) {
    if (isAbortError(caught)) {
      throw new ApiError("Request timed out.", 408, "request_timeout");
    }
    throw new ApiError("Network request failed.", 0, "network_error");
  } finally {
    clearTimeout(timeout);
  }
}

function isAbortError(caught: unknown) {
  return (
    (typeof DOMException === "function" &&
      caught instanceof DOMException &&
      caught.name === "AbortError") ||
    (caught instanceof Error && caught.name === "AbortError")
  );
}

async function parseApiResponse<T>(response: Response, schema: z.ZodType<T>) {
  if (response.ok) {
    if (response.status === 204) {
      return parseSuccessfulResponsePayload(undefined, schema, response.status);
    }
    const payload = await readJson(response);
    return parseSuccessfulResponsePayload(payload, schema, response.status);
  }

  const payload = await readJson(response);
  const envelope = parseApiErrorEnvelope(payload);
  throw new ApiError(
    envelope?.message ?? "Request failed.",
    response.status,
    envelope?.code ?? "request_failed"
  );
}

function parseSuccessfulResponsePayload<T>(
  payload: unknown,
  schema: z.ZodType<T>,
  status: number
): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError("Invalid server response.", status, "invalid_response");
  }
  return parsed.data;
}

async function readJson(response: Response) {
  if (!hasJsonResponseContentType(response.headers)) {
    return undefined;
  }
  if (hasOversizedJsonResponseLength(response.headers)) {
    return undefined;
  }
  try {
    const bytes = await response.arrayBuffer();
    return parseJsonResponseBytes(bytes);
  } catch {
    return undefined;
  }
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = refreshAccessTokenOnce().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function refreshAccessTokenOnce() {
  const refreshToken = getStoredAdminRefreshToken();
  if (!refreshToken) {
    clearAdminSession();
    return null;
  }

  const response = await fetchWithTimeout(apiUrlForPath("/auth/refresh"), {
    body: serializeJsonRequestBody({ refresh_token: refreshToken }),
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json"
    },
    method: "POST"
  });

  if (!response.ok) {
    if (shouldClearTokensAfterRefreshFailure(response.status)) {
      clearAdminSession();
    }
    return null;
  }

  const parsed = tokenResponseSchema.safeParse(await readJson(response));
  if (!parsed.success) {
    clearAdminSession();
    throw new ApiError(
      "Authentication refresh returned an invalid response.",
      response.status,
      "invalid_response"
    );
  }
  try {
    storeAdminTokens({
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token
    });
  } catch {
    clearAdminSession();
    throw new ApiError(
      "Authentication refresh could not be stored.",
      response.status,
      "auth_storage_failed"
    );
  }
  return parsed.data.access_token;
}

function readStoredAdminToken(
  key: string,
  storage: Pick<Storage, "getItem" | "removeItem">
) {
  const token = readAdminStorageItem(key, storage);
  if (token === null) {
    return null;
  }
  const safeToken = safeStoredAuthToken(token);
  if (!safeToken) {
    removeAdminStorageItem(key, storage);
    return null;
  }
  return safeToken;
}

function readAdminStorageItem(key: string, storage: Pick<Storage, "getItem">) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeAdminStorageItem(
  key: string,
  value: string,
  storage: Pick<Storage, "setItem">
) {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function removeAdminStorageItem(key: string, storage: Pick<Storage, "removeItem">) {
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function resolveAdminTokenStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function dispatchAdminAuthExpiredEvent() {
  try {
    window.dispatchEvent(new Event(adminAuthExpiredEvent));
    return true;
  } catch {
    return false;
  }
}

function apiBaseUrl() {
  return resolveApiBaseUrlFromEnvironment({
    configuredBaseUrl: import.meta.env.VITE_API_BASE_URL,
    environment: import.meta.env.VITE_ENVIRONMENT,
    productionBuild: import.meta.env.PROD
  });
}

function parseConfiguredApiBaseUrl(value: string) {
  try {
    const parsed = new URL(value);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("invalid");
    }
    return parsed;
  } catch {
    throw new ApiError(
      "API base URL must be a valid HTTP(S) URL.",
      0,
      "invalid_api_url"
    );
  }
}

function isPublicHttpsUrl(value: URL) {
  return value.protocol === "https:" && isPublicHostname(value.hostname);
}

function isPublicHostname(hostname: string) {
  const normalized = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  return (
    normalized !== "localhost" &&
    !normalized.endsWith(".localhost") &&
    !isPrivateIpv4Address(normalized) &&
    !isPrivateIpv6Address(normalized) &&
    (isIpv4Address(normalized) ||
      normalized.includes(":") ||
      isValidDnsHostname(normalized))
  );
}

function isIpv4Address(hostname: string) {
  const octets = hostname.split(".");
  if (octets.length !== 4 || octets.some((octet) => !/^[0-9]{1,3}$/.test(octet))) {
    return false;
  }
  return octets.every((octet) => {
    const parsed = Number(octet);
    return parsed >= 0 && parsed <= 255;
  });
}

function isPrivateIpv4Address(hostname: string) {
  const octets = hostname.split(".");
  if (octets.length !== 4 || octets.some((octet) => !/^[0-9]{1,3}$/.test(octet))) {
    return false;
  }
  const parsedOctets = octets.map((octet) => Number(octet));
  if (parsedOctets.some((octet) => octet < 0 || octet > 255)) {
    return false;
  }
  const first = parsedOctets[0] ?? -1;
  const second = parsedOctets[1] ?? -1;
  const third = parsedOctets[2] ?? -1;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 192 && second === 0 && (third === 0 || third === 2)) ||
    (first === 198 && (second === 18 || second === 19)) ||
    (first === 198 && second === 51 && third === 100) ||
    (first === 203 && second === 0 && third === 113) ||
    first >= 224
  );
}

function isPrivateIpv6Address(hostname: string) {
  return (
    hostname.includes(":") &&
    (hostname === "::" ||
      hostname === "::1" ||
      hostname.startsWith("::ffff:") ||
      hostname.startsWith("fc") ||
      hostname.startsWith("fd") ||
      hostname.startsWith("fe8") ||
      hostname.startsWith("fe9") ||
      hostname.startsWith("fea") ||
      hostname.startsWith("feb") ||
      hostname.startsWith("ff") ||
      hostname.startsWith("2001:db8:") ||
      hostname.startsWith("2001:0db8:"))
  );
}

function isValidDnsHostname(hostname: string) {
  if (
    hostname.length === 0 ||
    hostname.length > 253 ||
    !hostname.includes(".") ||
    /\s/.test(hostname)
  ) {
    return false;
  }
  const labels = hostname.split(".");
  return (
    labels.every(isValidDnsLabel) &&
    /[a-z]/.test(labels[labels.length - 1] ?? "")
  );
}

function isValidDnsLabel(label: string) {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
}

function isSafeRelativePath(path: string) {
  return (
    path.startsWith("/") &&
    !path.startsWith("//") &&
    !/^[a-z][a-z0-9+.-]*:/i.test(path) &&
    !path.includes("#") &&
    !/\s/.test(path)
  );
}

const apiErrorMessageSchema = z
  .string()
  .transform(normalizeApiErrorMessage)
  .pipe(z.string().min(1).max(300));

const apiErrorCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_]{0,79}$/);

const errorSchema = z.object({
  code: apiErrorCodeSchema,
  message: apiErrorMessageSchema
}).strict();

function normalizeApiErrorMessage(value: string) {
  return value
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
