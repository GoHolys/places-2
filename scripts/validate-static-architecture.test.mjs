import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import { validateStaticArchitecture } from "./validate-static-architecture.mjs";

const frontendApiClientFixture = [
  "const MAX_JSON_RESPONSE_CHARS = 1_000_000;",
  "const MAX_API_ERROR_MESSAGE_LENGTH = 300;",
  "const MAX_API_ERROR_CODE_LENGTH = 80;",
  "const CLIENT_ERROR_FALLBACK_MESSAGE = 'Request failed.';",
  "const CLIENT_ERROR_FALLBACK_CODE = 'client_error';",
  "const apiErrorMessageSchema = z",
  "  .string()",
  "  .transform(normalizeApiErrorMessage)",
  "  .pipe(z.string().min(1).max(300));",
  "const errorSchema = z.object({",
  "  code: z.string().min(1).max(80).regex(/^[a-z][a-z0-9_]*$/),",
  "  message: apiErrorMessageSchema",
  "}).strict();",
  "function parseConfiguredApiBaseUrl(value: string) {",
  "  const parsed = new URL(value.trim());",
  "  if (",
  "      ![\"http:\", \"https:\"].includes(parsed.protocol) ||",
  "      parsed.username ||",
  "      parsed.password ||",
  "      parsed.pathname !== \"/\" ||",
  "      parsed.search ||",
  "      parsed.hash",
  "  ) {",
  "    throw new Error(\"invalid\");",
  "  }",
  "  return parsed;",
  "}",
  "const authTokenSchema = z",
  "  .string()",
  "  .min(32)",
  "  .max(4096)",
  "  .refine((value) => value === value.trim() && !/\\s/.test(value));",
  "const tokenResponseSchema = z.object({",
  "  access_token: authTokenSchema,",
  "  refresh_token: authTokenSchema,",
  "  token_type: z.literal('bearer'),",
  "  user: z.object({}).passthrough()",
  "}).strict();",
  "async function performRequest(path: string, options: ApiRequestOptions) {",
  "  const accessToken = options.authenticated === false ? null : await getAccessToken();",
  "  if (options.authenticated !== false && !accessToken) {",
  "    await clearTokens();",
  "    notifyAuthenticationExpired();",
  "    if (!options.allowAnonymousRetry) {",
  "      throw new ApiClientError('Authentication is required.', 401, 'authentication_required');",
  "    }",
  "  }",
  "}",
  "let fatalUtf8DecoderSupported: boolean | null = null;",
  "let fatalUtf8DecoderConstructor: typeof TextDecoder | undefined;",
  "function normalizeApiErrorMessage(value: string) {",
  "  return value",
  "    .replace(/[\\u0000-\\u001F\\u007F]+/g, \" \")",
  "    .replace(/\\s+/g, \" \")",
  "    .trim();",
  "}",
  "export class ApiError extends Error {",
  "  readonly status: number;",
  "  readonly code: string;",
  "  constructor(message: string, status: number, code: string) {",
  "    super(normalizeClientErrorMessage(message));",
  "    this.status = normalizeClientErrorStatus(status);",
  "    this.code = normalizeClientErrorCode(code);",
  "  }",
  "}",
  "function normalizeClientErrorMessage(value: string) {",
  "  const normalized = value",
  "    .replace(/[\\u0000-\\u001F\\u007F]+/g, \" \")",
  "    .replace(/\\s+/g, \" \")",
  "    .trim();",
  "  return normalized ? normalized.slice(0, MAX_API_ERROR_MESSAGE_LENGTH) : CLIENT_ERROR_FALLBACK_MESSAGE;",
  "}",
  "function normalizeClientErrorCode(value: string) {",
  "  const normalized = value",
  "    .trim()",
  "    .toLowerCase()",
  "    .replace(/[^a-z0-9_]+/g, \"_\")",
  "    .replace(/^_+|_+$/g, \"\")",
  "    .slice(0, MAX_API_ERROR_CODE_LENGTH);",
  "  return /^[a-z][a-z0-9_]*$/.test(normalized) ? normalized : CLIENT_ERROR_FALLBACK_CODE;",
  "}",
  "function normalizeClientErrorStatus(value: number) {",
  "  return Number.isInteger(value) && value >= 0 && value <= 599 ? value : 0;",
  "}",
  "function resolveAdminTokenStorage(): Storage | null {",
  "  try {",
  "    return window.localStorage;",
  "  } catch {",
  "    return null;",
  "  }",
  "}",
  "export function hasStoredAdminAccessToken(storage: Pick<Storage, 'getItem' | 'removeItem'> | null = resolveAdminTokenStorage()) {",
  "  if (!storage) {",
  "    return false;",
  "  }",
  "  return Boolean(readStoredAdminToken(adminAccessTokenKey, storage));",
  "}",
  "export async function readJson(response: Response) {",
  "  if (hasOversizedJsonResponseLength(response.headers)) {",
  "    return undefined;",
  "  }",
  "  if (!hasJsonResponseContentType(response.headers)) {",
  "    return undefined;",
  "  }",
  "  try {",
  "    const bytes = await response.arrayBuffer();",
  "    return parseJsonResponseBytes(bytes);",
  "  } catch {",
  "    return undefined;",
  "  }",
  "}",
  "export function hasJsonResponseContentType(headers: Pick<Headers, \"get\">) {",
  "  const value = headers.get(\"content-type\");",
  "  if (!value) { return false; }",
  "  const mediaType = value.split(\";\", 1)[0].trim().toLowerCase();",
  "  return mediaType === \"application/json\" || mediaType.endsWith(\"+json\");",
  "}",
  "export function hasOversizedJsonResponseLength(headers: Pick<Headers, \"get\">) {",
  "  const value = headers.get(\"content-length\");",
  "  if (!value) { return false; }",
  "  const normalized = value.trim();",
  "  if (!/^\\d+$/.test(normalized)) { return false; }",
  "  return Number(normalized) > MAX_JSON_RESPONSE_CHARS;",
  "}",
  "export function parseJsonResponseText(text: string) {",
  "  if (text.length > MAX_JSON_RESPONSE_CHARS) { return undefined; }",
  "  return JSON.parse(text);",
  "}",
  "export function parseJsonResponseBytes(bytes: ArrayBuffer) {",
  "  if (bytes.byteLength === 0 || bytes.byteLength > MAX_JSON_RESPONSE_CHARS) { return undefined; }",
  "  const text = decodeUtf8ResponseBytes(bytes);",
  "  return parseJsonResponseText(text);",
  "}",
  "export function decodeUtf8ResponseBytes(bytes: ArrayBuffer) {",
  "  if (hasFatalUtf8Decoder()) {",
  "    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);",
  "  }",
  "  return decodeUtf8ResponseBytesFallback(bytes);",
  "}",
  "function hasFatalUtf8Decoder() {",
  "  const decoderConstructor = typeof TextDecoder === 'function' ? TextDecoder : undefined;",
  "  if (fatalUtf8DecoderSupported !== null && fatalUtf8DecoderConstructor === decoderConstructor) { return fatalUtf8DecoderSupported; }",
  "  fatalUtf8DecoderConstructor = decoderConstructor;",
  "  if (!decoderConstructor) { fatalUtf8DecoderSupported = false; return fatalUtf8DecoderSupported; }",
  "  try {",
  "    const decoder = new decoderConstructor('utf-8', { fatal: true });",
  "    try {",
  "      decoder.decode(new Uint8Array([0xc0, 0x80]));",
  "      fatalUtf8DecoderSupported = false;",
  "    } catch {",
  "      fatalUtf8DecoderSupported = true;",
  "    }",
  "  } catch {",
  "    fatalUtf8DecoderSupported = false;",
  "  }",
  "  return fatalUtf8DecoderSupported;",
  "}",
  "function decodeUtf8ResponseBytesFallback(bytes: ArrayBuffer) {",
  "  const view = new Uint8Array(bytes);",
  "  let text = '';",
  "  for (let index = 0; index < view.length;) {",
  "    const first = view[index];",
  "    const sequence = utf8Sequence(first);",
  "    let codePoint = sequence.codePoint;",
  "    const next = view[index + 1];",
  "    if ((next & 0xc0) !== 0x80) { throw new Error('invalid_utf8'); }",
  "    text += String.fromCodePoint(codePoint);",
  "    index += 1;",
  "  }",
  "  return text;",
  "}",
  "function utf8Sequence(first: number) {",
  "  if (first >= 0xc2 && first <= 0xdf) { return { codePoint: first & 0x1f, minimumCodePoint: 0x80, trailingBytes: 1 }; }",
  "  if (first >= 0xe0 && first <= 0xef) { return { codePoint: first & 0x0f, minimumCodePoint: 0x800, trailingBytes: 2 }; }",
  "  if (first >= 0xf0 && first <= 0xf4) { return { codePoint: first & 0x07, minimumCodePoint: 0x10000, trailingBytes: 3 }; }",
  "  throw new Error('invalid_utf8');",
  "}",
  "async function parseResponse<T>(response: Response, schema: z.ZodType<T>) {",
  "  if (response.status === 204) {",
  "    return parseSuccessfulResponsePayload(undefined, schema, response.status);",
  "  }",
  "  const payload = await readJson(response);",
  "  return parseSuccessfulResponsePayload(payload, schema, response.status);",
  "}",
  "function parseSuccessfulResponsePayload<T>(",
  "  payload: unknown,",
  "  schema: z.ZodType<T>,",
  "  status: number",
  "): T {",
  "  const parsed = schema.safeParse(payload);",
  "  if (!parsed.success) {",
  "    throw new ApiClientError('Invalid server response.', status, 'invalid_response');",
  "    throw new ApiError('Invalid server response.', status, 'invalid_response');",
  "  }",
  "  return parsed.data;",
  "}",
  "export function storeAdminTokens(input: { accessToken: unknown; refreshToken: unknown }, storage: Pick<Storage, 'removeItem' | 'setItem'> | null = resolveAdminTokenStorage()) {",
  "  const accessToken = safeStoredAuthToken(input.accessToken);",
  "  const refreshToken = safeStoredAuthToken(input.refreshToken);",
  "  const storedAccessToken = writeAdminStorageItem(adminAccessTokenKey, accessToken, storage);",
  "  const storedRefreshToken = storedAccessToken && writeAdminStorageItem(adminRefreshTokenKey, refreshToken, storage);",
  "  if (!storage) {",
  "    throw new ApiError('Admin session could not be stored.', 0, 'admin_storage_unavailable');",
  "  }",
  "  if (!storedAccessToken || !storedRefreshToken) {",
  "    clearStoredAdminTokens(storage);",
  "    throw new ApiError('Admin session could not be stored.', 0, 'admin_storage_unavailable');",
  "  }",
  "}",
  "export function clearStoredAdminTokens(storage: Pick<Storage, 'removeItem'> | null = resolveAdminTokenStorage()) {",
  "  if (!storage) {",
  "    return;",
  "  }",
  "  removeAdminStorageItem(adminAccessTokenKey, storage);",
  "  removeAdminStorageItem(adminRefreshTokenKey, storage);",
  "}",
  "export function clearAdminSession() {",
  "  clearStoredAdminTokens();",
  "  dispatchAdminAuthExpiredEvent();",
  "}",
  "function dispatchAdminAuthExpiredEvent() {",
  "  try {",
  "    window.dispatchEvent(new Event(adminAuthExpiredEvent));",
  "    return true;",
  "  } catch {",
  "    return false;",
  "  }",
  "}",
  "export function subscribeToAdminAuthExpired(listener: () => void) {",
  "  try {",
  "    window.addEventListener(adminAuthExpiredEvent, listener);",
  "  } catch {",
  "    return () => undefined;",
  "  }",
  "  return () => {",
  "    try {",
  "      window.removeEventListener(adminAuthExpiredEvent, listener);",
  "    } catch {",
  "      return undefined;",
  "    }",
  "  };",
  "}",
  "function readStoredAdminToken(key: string, storage: Pick<Storage, 'getItem' | 'removeItem'>) {",
  "  const rawToken = readAdminStorageItem(key, storage);",
  "  const token = safeStoredAuthToken(rawToken);",
  "  if (!token && rawToken !== null) { removeAdminStorageItem(key, storage); }",
  "  return token;",
  "}",
  "function readAdminStorageItem(key: string, storage: Pick<Storage, 'getItem'>) { try { return storage.getItem(key); } catch { return null; } }",
  "function writeAdminStorageItem(key: string, value: string, storage: Pick<Storage, 'setItem'>) { try { storage.setItem(key, value); return true; } catch { return false; } }",
  "function removeAdminStorageItem(key: string, storage: Pick<Storage, 'removeItem'>) { try { storage.removeItem(key); return true; } catch { return false; } }",
  "async function refreshAccessToken() {",
  "  const refreshToken = await getRefreshToken();",
  "  if (!refreshToken) {",
  "    await clearTokens();",
  "    notifyAuthenticationExpired();",
  "    return null;",
  "  }",
  "  const parsed = tokenResponseSchema.safeParse(await readJson(response));",
  "  if (!parsed.success) {",
  "    await clearTokens();",
  "    notifyAuthenticationExpired();",
  "    throw new ApiClientError('Authentication refresh returned an invalid response.', 200, 'invalid_auth_response');",
  "  }",
  "  if (!parsed.success) {",
  "    clearAdminSession();",
  "    throw new ApiError('Authentication refresh returned an invalid response.', 200, 'invalid_auth_response');",
  "  }",
  "  try {",
  "    await storeTokens({",
  "      accessToken: parsed.data.access_token,",
  "      refreshToken: parsed.data.refresh_token",
  "    });",
  "  } catch {",
  "    await clearTokens();",
  "    notifyAuthenticationExpired();",
  "    throw new ApiClientError('Authentication refresh could not be stored.', 200, 'auth_storage_failed');",
  "  }",
  "  try {",
  "    storeAdminTokens({",
  "      accessToken: parsed.data.access_token,",
  "      refreshToken: parsed.data.refresh_token",
  "    });",
  "  } catch {",
  "    clearAdminSession();",
  "    throw new ApiError('Authentication refresh could not be stored.', 200, 'auth_storage_failed');",
  "  }",
  "}",
  "async function fetchWithTimeout(url: string, init: RequestInit) {",
  "  const controller = new AbortController();",
  "  try {",
  "    return await fetch(url, { ...init, redirect: \"manual\", signal: controller.signal });",
  "  } catch (caught) {",
  "    if (isAbortError(caught)) {",
  "      throw new ApiClientError('Request timed out.', 408, 'request_timeout');",
  "    }",
  "    throw new ApiClientError('Network request failed.', 0, 'network_error');",
  "  }",
  "}",
  "function isAbortError(caught: unknown) {",
  "  return (",
  "    (typeof DOMException === 'function' &&",
  "      caught instanceof DOMException &&",
  "      caught.name === 'AbortError') ||",
  "    (caught instanceof Error && caught.name === 'AbortError')",
  "  );",
  "}",
  "function isPublicHttpsUrl(value: URL) {",
  "  return value.protocol === \"https:\" && isPublicHostname(value.hostname);",
  "}",
  "function isPublicHostname(hostname: string) {",
  "  const normalized = hostname",
  "    .toLowerCase()",
  "    .replace(/^\\[|\\]$/g, \"\")",
  "    .replace(/\\.$/, \"\");",
  "  return (",
  "    normalized !== \"localhost\" &&",
  "    !normalized.endsWith(\".localhost\") &&",
  "    !isPrivateIpv4Address(normalized) &&",
  "    !isPrivateIpv6Address(normalized) &&",
  "    (isIpv4Address(normalized) ||",
  "      normalized.includes(\":\") ||",
  "      isValidDnsHostname(normalized))",
  "  );",
  "}",
  "function isIpv4Address(hostname: string) {",
  "  const octets = hostname.split(\".\");",
  "  if (octets.length !== 4 || octets.some((octet) => !/^[0-9]{1,3}$/.test(octet))) {",
  "    return false;",
  "  }",
  "  return octets.every((octet) => {",
  "    const parsed = Number(octet);",
  "    return parsed >= 0 && parsed <= 255;",
  "  });",
  "}",
  "function isPrivateIpv4Address(hostname: string) {",
  "  const octets = hostname.split(\".\");",
  "  if (octets.length !== 4 || octets.some((octet) => !/^[0-9]{1,3}$/.test(octet))) {",
  "    return false;",
  "  }",
  "  const parsedOctets = octets.map((octet) => Number(octet));",
  "  if (parsedOctets.some((octet) => octet < 0 || octet > 255)) {",
  "    return false;",
  "  }",
  "  const first = parsedOctets[0] ?? -1;",
  "  const second = parsedOctets[1] ?? -1;",
  "  const third = parsedOctets[2] ?? -1;",
  "  return (",
  "    first === 0 ||",
  "    first === 10 ||",
  "    first === 127 ||",
  "    (first === 100 && second >= 64 && second <= 127) ||",
  "    (first === 169 && second === 254) ||",
  "    (first === 172 && second >= 16 && second <= 31) ||",
  "    (first === 192 && second === 168) ||",
  "    (first === 192 && second === 0 && (third === 0 || third === 2)) ||",
  "    (first === 198 && (second === 18 || second === 19)) ||",
  "    (first === 198 && second === 51 && third === 100) ||",
  "    (first === 203 && second === 0 && third === 113) ||",
  "    first >= 224",
  "  );",
  "}",
  "function isPrivateIpv6Address(hostname: string) {",
  "  return (",
  "    hostname.includes(\":\") &&",
  "    (hostname === \"::\" ||",
  "      hostname === \"::1\" ||",
  "      hostname.startsWith(\"::ffff:\") ||",
  "      hostname.startsWith(\"fc\") ||",
  "      hostname.startsWith(\"fd\") ||",
  "      hostname.startsWith(\"fe8\") ||",
  "      hostname.startsWith(\"fe9\") ||",
  "      hostname.startsWith(\"fea\") ||",
  "      hostname.startsWith(\"feb\") ||",
  "      hostname.startsWith(\"ff\") ||",
  "      hostname.startsWith(\"2001:db8:\") ||",
  "      hostname.startsWith(\"2001:0db8:\"))",
  "  );",
  "}",
  "function isValidDnsHostname(hostname: string) {",
  "  if (",
  "    hostname.length === 0 ||",
  "    hostname.length > 253 ||",
  "    !hostname.includes(\".\") ||",
  "    /\\s/.test(hostname)",
  "  ) {",
  "    return false;",
  "  }",
  "  const labels = hostname.split(\".\");",
  "  return (",
  "    labels.every(isValidDnsLabel) &&",
  "    /[a-z]/.test(labels[labels.length - 1] ?? \"\")",
  "  );",
  "}",
  "function isValidDnsLabel(label: string) {",
  "  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);",
  "}",
  "export function request() { return fetch('/api'); }",
  ""
].join("\n");

const frontendApiErrorClassFixture = [
  "const MAX_API_ERROR_MESSAGE_LENGTH = 300;",
  "const MAX_API_ERROR_CODE_LENGTH = 80;",
  "const CLIENT_ERROR_FALLBACK_MESSAGE = 'Request failed.';",
  "const CLIENT_ERROR_FALLBACK_CODE = 'client_error';",
  "export class ApiClientError extends Error {",
  "  readonly status: number;",
  "  readonly code: string;",
  "  constructor(message: string, status: number, code: string) {",
  "    super(normalizeClientErrorMessage(message));",
  "    this.status = normalizeClientErrorStatus(status);",
  "    this.code = normalizeClientErrorCode(code);",
  "  }",
  "}",
  "function normalizeClientErrorMessage(value: string) {",
  "  const normalized = value",
  "    .replace(/[\\u0000-\\u001F\\u007F]+/g, \" \")",
  "    .replace(/\\s+/g, \" \")",
  "    .trim();",
  "  return normalized ? normalized.slice(0, MAX_API_ERROR_MESSAGE_LENGTH) : CLIENT_ERROR_FALLBACK_MESSAGE;",
  "}",
  "function normalizeClientErrorCode(value: string) {",
  "  const normalized = value",
  "    .trim()",
  "    .toLowerCase()",
  "    .replace(/[^a-z0-9_]+/g, \"_\")",
  "    .replace(/^_+|_+$/g, \"\")",
  "    .slice(0, MAX_API_ERROR_CODE_LENGTH);",
  "  return /^[a-z][a-z0-9_]*$/.test(normalized) ? normalized : CLIENT_ERROR_FALLBACK_CODE;",
  "}",
  "function normalizeClientErrorStatus(value: number) {",
  "  return Number.isInteger(value) && value >= 0 && value <= 599 ? value : 0;",
  "}",
  ""
].join("\n");

const mobileLocalStorageFixture = [
  "import { LOCAL_STORAGE_VALUE_MAX_CHARS } from './storageLimits';",
  "export const localStorage = createStorage();",
  "export const LOCAL_STORAGE_KEY_MAX_CHARS = 160;",
  "const safeLocalStorageKeyPattern = /^[A-Za-z0-9:_-]+$/;",
  "export function isSafeLocalStorageKey(key: string) {",
  "  return isBoundedLocalStorageKey(key) && safeLocalStorageKeyPattern.test(key);",
  "}",
  "export function isBoundedLocalStorageKey(key: string) {",
  "  return key.length > 0 && key.length <= LOCAL_STORAGE_KEY_MAX_CHARS;",
  "}",
  "export function isBoundedLocalStorageValue(value: string) {",
  "  return value.length > 0 && value.length <= LOCAL_STORAGE_VALUE_MAX_CHARS;",
  "}",
  "export function readLocalString(key: string) {",
  "  if (!isSafeLocalStorageKey(key)) { return undefined; }",
  "  const value = localStorage.getString(key);",
  "  return value && isBoundedLocalStorageValue(value) ? value : undefined;",
  "}",
  "export function writeLocalString(key: string, value: string) {",
  "  if (!isSafeLocalStorageKey(key) || !isBoundedLocalStorageValue(value)) { return false; }",
  "  localStorage.set(key, value);",
  "  return true;",
  "}",
  "export function deleteLocalValue(key: string) {",
  "  if (!isBoundedLocalStorageKey(key)) { return false; }",
  "  localStorage.delete(key);",
  "  return true;",
  "}",
  "export function readLocalKeys() {",
  "  return localStorage.getAllKeys().filter(isBoundedLocalStorageKey);",
  "}",
  ""
].join("\n");

const mobileJsonCacheFixture = [
  "import { LOCAL_STORAGE_VALUE_MAX_CHARS } from './storageLimits';",
  "export const LOCAL_JSON_CACHE_MAX_CHARS = LOCAL_STORAGE_VALUE_MAX_CHARS;",
  "export function parseLocalJsonCache(value: string | null | undefined) {",
  "  if (!value || value.length > LOCAL_JSON_CACHE_MAX_CHARS) { return null; }",
  "  return JSON.parse(value);",
  "}",
  "export function stringifyLocalJsonCache(value: unknown) {",
  "  const serialized = JSON.stringify(value);",
  "  return serialized.length <= LOCAL_JSON_CACHE_MAX_CHARS ? serialized : null;",
  "}",
  ""
].join("\n");

test("accepts clean production source fixtures", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "backend/app/modules/auth/auth_router.py":
      "from app.modules.auth.repository import AuthRepository\n\n\ndef auth_service(session):\n    return AuthService(AuthRepository(session))\n",
    "mobile/src/components/PlaceCard.tsx": "export function PlaceCard() { return null; }\n",
    "mobile/src/shared/storage/jsonCache.ts": mobileJsonCacheFixture,
    "mobile/src/shared/api/client.ts": frontendApiClientFixture,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), []);
});

test("rejects placeholder markers and fake production dependencies", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "# TODO replace this\n",
    "mobile/src/provider.ts": "export class FakeProvider {}\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "backend/app/main.py contains a production TODO marker.",
    "mobile/src/provider.ts appears to define or reference a fake production dependency."
  ]);
});

test("rejects broad production suppression comments", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "value = load()  # type: ignore\nother = compute()  # noqa\n",
    "backend/app/worker.py": "from app.core import tasks as tasks  # noqa: F401\n",
    "mobile/src/components/PlaceCard.tsx": "// @ts-ignore\nexport const value = unsafe();\n",
    "admin/src/routes/PlacesRoute.tsx": "/* eslint-disable */\nexport function PlacesRoute() { return null; }\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "backend/app/main.py contains a production Python type-ignore suppression; fix the issue or use a narrow tool-specific rule code.",
    "backend/app/main.py contains a production broad noqa suppression; fix the issue or use a narrow tool-specific rule code.",
    "mobile/src/components/PlaceCard.tsx contains a production TypeScript suppression; fix the issue or use a narrow tool-specific rule code.",
    "admin/src/routes/PlacesRoute.tsx contains a production ESLint suppression; fix the issue or use a narrow tool-specific rule code."
  ]);
});

test("rejects production debug output", () => {
  const root = fixtureRoot({
    "backend/app/main.py":
      "def create_app():\n    print('booting')\n    logger.warning('failed', error=str(exc))\n",
    "backend/app/cli.py": "def main():\n    print('admin_ready')\n",
    "mobile/src/components/PlaceCard.tsx":
      "export function PlaceCard() { console.warn('debug'); return null; }\n",
    "admin/src/routes/PlacesRoute.tsx":
      "export function PlacesRoute() { debugger; return null; }\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "backend/app/main.py uses production print output; use structured logging instead.",
    "backend/app/main.py logs raw exception text; use safe_log_error before structured logging.",
    "mobile/src/components/PlaceCard.tsx uses production console output; route diagnostics through observability helpers.",
    "admin/src/routes/PlacesRoute.tsx contains a production debugger statement."
  ]);
});

test("rejects database commits in backend HTTP routers", () => {
  const root = fixtureRoot({
    "backend/app/modules/auth/auth_router.py":
      "async def route(session):\n    await session.commit()\n",
    "backend/app/modules/users/users_service.py":
      "async def delete(service):\n    await service.repository.session.commit()\n",
    "mobile/src/components/PlaceCard.tsx": "export function PlaceCard() { return null; }\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "backend/app/modules/auth/auth_router.py commits database transactions in an HTTP router; move commits into services."
  ]);
});

test("rejects direct repository construction in backend router bodies", () => {
  const root = fixtureRoot({
    "backend/app/modules/auth/auth_router.py":
      "def auth_service(session):\n    return AuthService(AuthRepository(session))\n\nasync def route(session):\n    repo = AuthRepository(session)\n    return await repo.get_user()\n",
    "mobile/src/components/PlaceCard.tsx": "export function PlaceCard() { return null; }\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "backend/app/modules/auth/auth_router.py constructs repositories outside a service dependency factory; delegate repository work to services."
  ]);
});

test("rejects backend routers reaching through services to repositories", () => {
  const root = fixtureRoot({
    "backend/app/modules/places/places_router.py":
      "def places_service(session):\n    return PlacesService(PlacesRepository(session))\n\nasync def route(service):\n    return await service.repository.session.commit()\n",
    "mobile/src/components/PlaceCard.tsx": "export function PlaceCard() { return null; }\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "backend/app/modules/places/places_router.py commits database transactions in an HTTP router; move commits into services.",
    "backend/app/modules/places/places_router.py reaches through a service to its repository; expose service methods instead."
  ]);
});

test("rejects production TypeScript any usage", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/api.ts": "export function parse(value: any) { return value as any; }\n",
    "admin/src/api/types.ts": "export type Payload = Record<string, any>;\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/api.ts uses production TypeScript any (type annotation).",
    "mobile/src/api.ts uses production TypeScript any (type assertion).",
    "admin/src/api/types.ts uses production TypeScript any (Record value)."
  ]);
});

test("rejects direct frontend fetch outside shared API clients", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/modules/places/places.api.ts": "export function load() { return fetch('/places'); }\n",
    "admin/src/routes/PlacesRoute.tsx": "export function PlacesRoute() { void fetch('/admin/places'); return null; }\n",
    "mobile/src/shared/api/client.ts": frontendApiClientFixture,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/modules/places/places.api.ts calls fetch directly; use the shared API client boundary.",
    "admin/src/routes/PlacesRoute.tsx calls fetch directly; use the shared API client boundary."
  ]);
});

test("rejects direct mobile native URL opens outside the shared helper", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/modules/places/link.ts":
      "import { Linking } from 'react-native';\nexport function open(url: string) { return Linking.openURL(url); }\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/modules/places/link.ts opens native URLs directly; use the shared openNativeUrl helper."
  ]);
});

test("rejects direct mobile NetInfo subscriptions outside the shared helper", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/app/_layout.tsx":
      "import NetInfo from '@react-native-community/netinfo';\nexport function listen() { return NetInfo.addEventListener(() => undefined); }\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/app/_layout.tsx subscribes to NetInfo directly; use the shared networkStatus helper."
  ]);
});

test("rejects direct mobile native text sharing outside the shared helper", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/modules/places/share.ts":
      "import { Share } from 'react-native';\nexport function share(message: string) { return Share.share({ message }); }\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/modules/places/share.ts shares native text directly; use the shared shareNativeText helper."
  ]);
});

test("rejects weakened mobile native URL helpers", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/utils/openNativeUrl.ts": [
      "import { Linking } from 'react-native';",
      "export type NativeUrlKind = 'http' | 'maps' | 'phone';",
      "export async function openNativeUrl(url: string, kind: NativeUrlKind) {",
      "  await Linking.openURL(url);",
      "  return true;",
      "}",
      ""
    ].join("\n"),
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/utils/openNativeUrl.ts must bound phone URLs to normalized tel links.",
    "mobile/src/shared/utils/openNativeUrl.ts must restrict map URLs to the canonical Google Maps directions endpoint.",
    "mobile/src/shared/utils/openNativeUrl.ts must restrict HTTP URLs to credential-free public HTTP(S) links.",
    "mobile/src/shared/utils/openNativeUrl.ts must check native URL support before opening links.",
    "mobile/src/shared/utils/openNativeUrl.ts must fail soft when native URL checks or opens throw."
  ]);
});

test("rejects weakened mobile native share helpers", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/utils/shareNativeText.ts": [
      "import { Share } from 'react-native';",
      "export type NativeShareOutcome = 'shared' | 'dismissed' | 'failed';",
      "export async function shareNativeText(message: string): Promise<NativeShareOutcome> {",
      "  await Share.share({ message });",
      "  return 'shared';",
      "}",
      "export function normalizeNativeShareMessage(message: string) { return message; }",
      ""
    ].join("\n"),
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/utils/shareNativeText.ts must keep native share messages length-bounded.",
    "mobile/src/shared/utils/shareNativeText.ts must normalize and bound native share messages before opening the share sheet.",
    "mobile/src/shared/utils/shareNativeText.ts must reject blank native share messages before invoking the native share sheet.",
    "mobile/src/shared/utils/shareNativeText.ts must distinguish dismissed native share sheets from completed shares.",
    "mobile/src/shared/utils/shareNativeText.ts must fail soft when native sharing throws."
  ]);
});

test("rejects raw mobile local storage access outside shared storage helpers", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/storage/localStorage.ts": mobileLocalStorageFixture,
    "mobile/src/modules/discovery/cache.ts":
      "import { localStorage as rawStorage } from '../../shared/storage/localStorage';\nexport function read() { return rawStorage; }\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/modules/discovery/cache.ts accesses raw mobile localStorage directly; use safe helpers from shared storage/localStorage."
  ]);
});

test("rejects mobile local storage helpers without bounded key validation", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/storage/localStorage.ts":
      "export const localStorage = createStorage();\nexport function readLocalString(key: string) { return localStorage.getString(key); }\nexport function writeLocalString(key: string, value: string) { localStorage.set(key, value); return true; }\nexport function deleteLocalValue(key: string) { localStorage.delete(key); return true; }\nexport function readLocalKeys() { return localStorage.getAllKeys(); }\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/storage/localStorage.ts must define a tight mobile local-storage key cap.",
    "mobile/src/shared/storage/localStorage.ts must share the mobile local-storage value cap with JSON cache serialization.",
    "mobile/src/shared/storage/localStorage.ts must restrict new local-storage read/write keys to storage-safe characters.",
    "mobile/src/shared/storage/localStorage.ts must expose a bounded-key helper for cleanup-safe operations.",
    "mobile/src/shared/storage/localStorage.ts must expose a storage-safe key helper for reads and writes.",
    "mobile/src/shared/storage/localStorage.ts must expose a bounded-value helper for local-storage payloads.",
    "mobile/src/shared/storage/localStorage.ts must reject unsafe read keys and unbounded read values before returning MMKV data.",
    "mobile/src/shared/storage/localStorage.ts must reject unsafe write keys and unbounded values before touching MMKV.",
    "mobile/src/shared/storage/localStorage.ts must keep deletes bounded while allowing cleanup of legacy keys.",
    "mobile/src/shared/storage/localStorage.ts must filter enumerated MMKV keys through the bounded-key helper."
  ]);
});

test("rejects mobile JSON cache helpers without the shared storage value limit", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/storage/jsonCache.ts":
      "export const LOCAL_JSON_CACHE_MAX_CHARS = 2_000_000;\nexport function parseLocalJsonCache(value: string | null | undefined) { return JSON.parse(value ?? 'null'); }\nexport function stringifyLocalJsonCache(value: unknown) { return JSON.stringify(value); }\n",
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/storage/jsonCache.ts must share the mobile local-storage value cap.",
    "mobile/src/shared/storage/jsonCache.ts must expose the JSON cache cap from the shared storage value limit.",
    "mobile/src/shared/storage/jsonCache.ts must reject empty and oversized JSON cache values before parsing.",
    "mobile/src/shared/storage/jsonCache.ts must reject oversized JSON cache serialization before storage."
  ]);
});

test("rejects raw frontend error messages before UI display", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/modules/auth/screens/AccountScreen.tsx":
      "export function handle(caught: unknown) { setError(caught instanceof Error ? caught.message : 'failed'); }\n",
    "admin/src/components/LoginPanel.tsx":
      "export function errorMessage(error: unknown) { return error instanceof Error ? error.message : 'failed'; }\n",
    "mobile/src/shared/api/client.ts": frontendApiClientFixture,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/modules/auth/screens/AccountScreen.tsx:1 renders raw error messages; use the shared text snippet formatter before UI display.",
    "admin/src/components/LoginPanel.tsx:1 renders raw error messages; use the shared text snippet formatter before UI display."
  ]);
});

test("rejects frontend API clients without declared JSON response length guards", () => {
  const weakenedClient = frontendApiClientFixture
    .replace("const MAX_JSON_RESPONSE_CHARS = 1_000_000;", "const MAX_JSON_RESPONSE_CHARS = 10_000_000;")
    .replace(
      "  if (hasOversizedJsonResponseLength(response.headers)) {\n    return undefined;\n  }\n",
      ""
    )
    .replace(
      "export function hasOversizedJsonResponseLength(headers: Pick<Headers, \"get\">)",
      "export function hasOversizedJsonResponseLength(headers: Headers)"
    )
    .replace("const value = headers.get(\"content-length\");", "const value = null;")
    .replace("  if (!/^\\d+$/.test(normalized)) { return false; }\n", "")
    .replace("return Number(normalized) > MAX_JSON_RESPONSE_CHARS;", "return false;")
    .replace(
      "if (text.length > MAX_JSON_RESPONSE_CHARS) { return undefined; }",
      "if (false) { return undefined; }"
    );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must define the shared JSON response size cap.",
    "mobile/src/shared/api/client.ts must reject declared oversized JSON responses before reading the body.",
    "mobile/src/shared/api/client.ts must expose a testable declared response-length helper.",
    "mobile/src/shared/api/client.ts must inspect the Content-Length header before JSON response parsing.",
    "mobile/src/shared/api/client.ts must ignore malformed Content-Length values.",
    "mobile/src/shared/api/client.ts must compare declared response length to the shared cap.",
    "mobile/src/shared/api/client.ts must still cap undeclared JSON response text after reading."
  ]);
});

test("rejects frontend API clients that follow automatic redirects", () => {
  const weakenedClient = frontendApiClientFixture.replace(
    "return await fetch(url, { ...init, redirect: \"manual\", signal: controller.signal });",
    "return await fetch(url, { ...init, signal: controller.signal });"
  );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must disable automatic redirects for API requests."
  ]);
});

test("rejects frontend API clients with unbound fetch timeout errors", () => {
  const weakenedClient = frontendApiClientFixture.replace(
    "  } catch (caught) {\n",
    "  } catch {\n"
  );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must classify timeout and network API errors without assuming DOMException exists."
  ]);
});

test("rejects frontend API clients that assume DOMException exists for abort errors", () => {
  const weakenedClient = frontendApiClientFixture
    .replace(
      "    if (isAbortError(caught)) {\n",
      "    if (caught instanceof DOMException && caught.name === 'AbortError') {\n"
    )
    .replace(
      "function isAbortError(caught: unknown) {\n" +
        "  return (\n" +
        "    (typeof DOMException === 'function' &&\n" +
        "      caught instanceof DOMException &&\n" +
        "      caught.name === 'AbortError') ||\n" +
        "    (caught instanceof Error && caught.name === 'AbortError')\n" +
        "  );\n" +
        "}\n",
      ""
    );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must classify timeout and network API errors without assuming DOMException exists."
  ]);
});

test("rejects frontend API clients that allow unsafe API base URLs", () => {
  const weakenedClient = frontendApiClientFixture
    .replace("      parsed.pathname !== \"/\" ||\n", "")
    .replace(
      "    !isPrivateIpv4Address(normalized) &&\n    !isPrivateIpv6Address(normalized)",
      "    true"
    )
    .replace(
      "      normalized.includes(\":\") ||\n      isValidDnsHostname(normalized)",
      "      normalized.includes(\":\")"
    );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": weakenedClient
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must reject path-prefixed API base URLs.",
    "mobile/src/shared/api/client.ts must reject malformed DNS, localhost, and private IP API base URLs in release builds.",
    "admin/src/api/client.ts must reject path-prefixed API base URLs.",
    "admin/src/api/client.ts must reject malformed DNS, localhost, and private IP API base URLs in release builds."
  ]);
});

test("rejects frontend API clients without JSON response content-type guards", () => {
  const weakenedClient = frontendApiClientFixture
    .replace(
      "  if (!hasJsonResponseContentType(response.headers)) {\n    return undefined;\n  }\n",
      ""
    )
    .replace(
      "export function hasJsonResponseContentType(headers: Pick<Headers, \"get\">) {\n" +
        "  const value = headers.get(\"content-type\");\n" +
        "  if (!value) { return false; }\n" +
        "  const mediaType = value.split(\";\", 1)[0].trim().toLowerCase();\n" +
        "  return mediaType === \"application/json\" || mediaType.endsWith(\"+json\");\n" +
        "}",
      "export function hasJsonResponseContentType(headers: Headers) {\n  return true;\n}"
    );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must reject non-JSON response content types before reading the body.",
    "mobile/src/shared/api/client.ts must expose a testable JSON response content-type helper.",
    "mobile/src/shared/api/client.ts must inspect the Content-Type header before JSON response parsing.",
    "mobile/src/shared/api/client.ts must accept application/json and structured +json response media types."
  ]);
});

test("rejects frontend API clients without fatal UTF-8 JSON response decoding", () => {
  const weakenedClient = frontendApiClientFixture
    .replace("    const bytes = await response.arrayBuffer();", "    const text = await response.text();")
    .replace("    return parseJsonResponseBytes(bytes);", "    return parseJsonResponseText(text);")
    .replace(
      "export function parseJsonResponseBytes(bytes: ArrayBuffer) {\n" +
        "  if (bytes.byteLength === 0 || bytes.byteLength > MAX_JSON_RESPONSE_CHARS) { return undefined; }\n" +
        "  const text = decodeUtf8ResponseBytes(bytes);\n" +
        "  return parseJsonResponseText(text);\n" +
        "}\n" +
        "export function decodeUtf8ResponseBytes(bytes: ArrayBuffer) {\n" +
        "  if (hasFatalUtf8Decoder()) {\n" +
        "    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);\n" +
        "  }\n" +
        "  return decodeUtf8ResponseBytesFallback(bytes);\n" +
        "}\n" +
        "function hasFatalUtf8Decoder() {\n" +
        "  const decoderConstructor = typeof TextDecoder === 'function' ? TextDecoder : undefined;\n" +
        "  if (fatalUtf8DecoderSupported !== null && fatalUtf8DecoderConstructor === decoderConstructor) { return fatalUtf8DecoderSupported; }\n" +
        "  fatalUtf8DecoderConstructor = decoderConstructor;\n" +
        "  if (!decoderConstructor) { fatalUtf8DecoderSupported = false; return fatalUtf8DecoderSupported; }\n" +
        "  try {\n" +
        "    const decoder = new decoderConstructor('utf-8', { fatal: true });\n" +
        "    try {\n" +
        "      decoder.decode(new Uint8Array([0xc0, 0x80]));\n" +
        "      fatalUtf8DecoderSupported = false;\n" +
        "    } catch {\n" +
        "      fatalUtf8DecoderSupported = true;\n" +
        "    }\n" +
        "  } catch {\n" +
        "    fatalUtf8DecoderSupported = false;\n" +
        "  }\n" +
        "  return fatalUtf8DecoderSupported;\n" +
        "}\n" +
        "function decodeUtf8ResponseBytesFallback(bytes: ArrayBuffer) {\n" +
        "  const view = new Uint8Array(bytes);\n" +
        "  let text = '';\n" +
        "  for (let index = 0; index < view.length;) {\n" +
        "    const first = view[index];\n" +
        "    const sequence = utf8Sequence(first);\n" +
        "    let codePoint = sequence.codePoint;\n" +
        "    const next = view[index + 1];\n" +
        "    if ((next & 0xc0) !== 0x80) { throw new Error('invalid_utf8'); }\n" +
        "    text += String.fromCodePoint(codePoint);\n" +
        "    index += 1;\n" +
        "  }\n" +
        "  return text;\n" +
        "}\n" +
        "function utf8Sequence(first: number) {\n" +
        "  if (first >= 0xc2 && first <= 0xdf) { return { codePoint: first & 0x1f, minimumCodePoint: 0x80, trailingBytes: 1 }; }\n" +
        "  if (first >= 0xe0 && first <= 0xef) { return { codePoint: first & 0x0f, minimumCodePoint: 0x800, trailingBytes: 2 }; }\n" +
        "  if (first >= 0xf0 && first <= 0xf4) { return { codePoint: first & 0x07, minimumCodePoint: 0x10000, trailingBytes: 3 }; }\n" +
        "  throw new Error('invalid_utf8');\n" +
        "}\n",
      ""
    );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must reject declared oversized JSON responses before reading the body.",
    "mobile/src/shared/api/client.ts must reject non-JSON response content types before reading the body.",
    "mobile/src/shared/api/client.ts must expose a testable JSON response byte decoder.",
    "mobile/src/shared/api/client.ts must reject empty and oversized JSON response byte payloads.",
    "mobile/src/shared/api/client.ts must reject invalid UTF-8 JSON response bytes.",
    "mobile/src/shared/api/client.ts must verify fatal UTF-8 decoder support before trusting native TextDecoder.",
    "mobile/src/shared/api/client.ts must keep a fatal UTF-8 decoder fallback when native TextDecoder is absent or non-fatal.",
    "mobile/src/shared/api/client.ts must manually validate UTF-8 continuation bytes before fallback decoding.",
    "mobile/src/shared/api/client.ts must reject overlong and out-of-range UTF-8 lead bytes in fallback decoding.",
    "mobile/src/shared/api/client.ts must parse API response bytes through the fatal UTF-8 JSON helper.",
    "mobile/src/shared/api/client.ts must fail soft when API response body reads fail."
  ]);
});

test("rejects frontend API clients without normalized API error messages", () => {
  const weakenedClient = frontendApiClientFixture
    .replace(
      "const apiErrorMessageSchema = z\n" +
        "  .string()\n" +
        "  .transform(normalizeApiErrorMessage)\n" +
        "  .pipe(z.string().min(1).max(300));",
      "const apiErrorMessageSchema = z.string().min(1).max(300);"
    )
    .replace(
      "function normalizeApiErrorMessage(value: string) {\n" +
        "  return value\n" +
        "    .replace(/[\\u0000-\\u001F\\u007F]+/g, \" \")\n" +
        "    .replace(/\\s+/g, \" \")\n" +
        "    .trim();\n" +
        "}\n",
      ""
    )
    .replace("  message: apiErrorMessageSchema", "  message: z.string().min(1).max(300)");
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must normalize and bound API error messages before UI display.",
    "mobile/src/shared/api/client.ts must collapse control characters and whitespace in API error messages.",
    "mobile/src/shared/api/client.ts must parse error envelopes through the normalized error-message schema."
  ]);
});

test("rejects frontend API error classes without normalized constructor fields", () => {
  const weakenedMobileErrorClass = frontendApiErrorClassFixture
    .replace("    super(normalizeClientErrorMessage(message));", "    super(message);")
    .replace(
      "    this.status = normalizeClientErrorStatus(status);",
      "    this.status = status;"
    )
    .replace("    this.code = normalizeClientErrorCode(code);", "    this.code = code;");
  const weakenedAdminClient = frontendApiClientFixture
    .replace("    super(normalizeClientErrorMessage(message));", "    super(message);")
    .replace(
      "    this.status = normalizeClientErrorStatus(status);",
      "    this.status = status;"
    )
    .replace("    this.code = normalizeClientErrorCode(code);", "    this.code = code;");
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/errors.ts": weakenedMobileErrorClass,
    "mobile/src/shared/api/client.ts": frontendApiClientFixture,
    "admin/src/api/client.ts": weakenedAdminClient
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/errors.ts must route direct API client error constructor inputs through normalized fields.",
    "admin/src/api/client.ts must route direct API client error constructor inputs through normalized fields."
  ]);
});

test("rejects frontend API clients that expose raw schema errors for successful responses", () => {
  const weakenedClient = frontendApiClientFixture
    .replace(
      "    return parseSuccessfulResponsePayload(undefined, schema, response.status);\n",
      "    return schema.parse(undefined);\n"
    )
    .replace(
      "  return parseSuccessfulResponsePayload(payload, schema, response.status);\n",
      "  return schema.parse(payload);\n"
    )
    .replace(
      "function parseSuccessfulResponsePayload<T>(\n" +
        "  payload: unknown,\n" +
        "  schema: z.ZodType<T>,\n" +
        "  status: number\n" +
        "): T {\n" +
        "  const parsed = schema.safeParse(payload);\n" +
        "  if (!parsed.success) {\n" +
        "    throw new ApiClientError('Invalid server response.', status, 'invalid_response');\n" +
        "    throw new ApiError('Invalid server response.', status, 'invalid_response');\n" +
        "  }\n" +
        "  return parsed.data;\n" +
        "}\n",
      ""
    );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must convert malformed successful API responses into stable client errors.",
    "mobile/src/shared/api/client.ts must validate successful response bodies through the stable response parser."
  ]);
});

test("rejects frontend API clients that parse refresh responses as bare token pairs", () => {
  const backendTokenResponseSchema =
    "const tokenResponseSchema = z.object({\n" +
    "  access_token: authTokenSchema,\n" +
    "  refresh_token: authTokenSchema,\n" +
    "  token_type: z.literal('bearer'),\n" +
    "  user: z.object({}).passthrough()\n" +
    "}).strict();";
  const bareTokenResponseSchema =
    "const tokenResponseSchema = z.object({\n" +
    "  access_token: authTokenSchema,\n" +
    "  refresh_token: authTokenSchema\n" +
    "}).strict();";
  const weakenedClient = frontendApiClientFixture.replace(
    backendTokenResponseSchema,
    bareTokenResponseSchema
  );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedClient,
    "admin/src/api/client.ts": weakenedClient
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must parse auth refresh responses as the backend TokenResponse envelope before storing tokens.",
    "admin/src/api/client.ts must parse auth refresh responses as the backend TokenResponse envelope before storing tokens."
  ]);
});

test("rejects frontend API clients that keep tokens after invalid refresh envelopes", () => {
  const weakenedMobileClient = frontendApiClientFixture
    .replace(
      "  if (!parsed.success) {\n" +
        "    await clearTokens();\n" +
        "    notifyAuthenticationExpired();\n",
      "  if (!parsed.success) {\n"
    );
  const weakenedAdminClient = frontendApiClientFixture
    .replace(
      "  if (!parsed.success) {\n" +
        "    clearAdminSession();\n" +
        "    throw new ApiError('Authentication refresh returned an invalid response.', 200, 'invalid_auth_response');\n" +
        "  }\n",
      "  if (!parsed.success) {\n" +
        "    throw new ApiError('Authentication refresh returned an invalid response.', 200, 'invalid_auth_response');\n" +
        "  }\n"
    );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedMobileClient,
    "admin/src/api/client.ts": weakenedAdminClient
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must clear mobile tokens and notify auth expiry when refresh returns an invalid token envelope.",
    "admin/src/api/client.ts must clear the admin session when refresh returns an invalid token envelope."
  ]);
});

test("rejects frontend API clients that keep sessions after refreshed token storage failures", () => {
  const weakenedMobileClient = frontendApiClientFixture.replace(
    "  } catch {\n" +
      "    await clearTokens();\n" +
      "    notifyAuthenticationExpired();\n" +
      "    throw new ApiClientError('Authentication refresh could not be stored.', 200, 'auth_storage_failed');\n" +
      "  }\n",
    "  } catch {\n" +
      "    throw new ApiClientError('Authentication refresh could not be stored.', 200, 'auth_storage_failed');\n" +
      "  }\n"
  );
  const weakenedAdminClient = frontendApiClientFixture.replace(
    "  } catch {\n" +
      "    clearAdminSession();\n" +
      "    throw new ApiError('Authentication refresh could not be stored.', 200, 'auth_storage_failed');\n" +
      "  }\n",
    "  } catch {\n" +
      "    throw new ApiError('Authentication refresh could not be stored.', 200, 'auth_storage_failed');\n" +
      "  }\n"
  );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedMobileClient,
    "admin/src/api/client.ts": weakenedAdminClient
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must clear mobile tokens and notify auth expiry when refreshed token storage fails.",
    "admin/src/api/client.ts must clear the admin session when refreshed token storage fails."
  ]);
});

test("rejects mobile API clients that keep partial sessions when refresh token is missing", () => {
  const weakenedMobileClient = frontendApiClientFixture.replace(
    "  if (!refreshToken) {\n" +
      "    await clearTokens();\n" +
      "    notifyAuthenticationExpired();\n" +
      "    return null;\n" +
      "  }\n",
    "  if (!refreshToken) {\n" +
      "    return null;\n" +
      "  }\n"
  );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedMobileClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must clear mobile tokens and notify auth expiry when refresh cannot find a refresh token."
  ]);
});

test("rejects mobile API clients that keep partial sessions when access token is missing", () => {
  const weakenedMobileClient = frontendApiClientFixture.replace(
    "  if (options.authenticated !== false && !accessToken) {\n" +
      "    await clearTokens();\n" +
      "    notifyAuthenticationExpired();\n" +
      "    if (!options.allowAnonymousRetry) {\n" +
      "      throw new ApiClientError('Authentication is required.', 401, 'authentication_required');\n" +
      "    }\n" +
      "  }\n",
    "  if (options.authenticated !== false && !accessToken) {\n" +
      "    if (!options.allowAnonymousRetry) {\n" +
      "      throw new ApiClientError('Authentication is required.', 401, 'authentication_required');\n" +
      "    }\n" +
      "  }\n"
  );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedMobileClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must clear mobile tokens and notify auth expiry when an authenticated request has no access token."
  ]);
});

test("rejects mobile API clients that keep partial sessions during anonymous retry requests", () => {
  const weakenedMobileClient = frontendApiClientFixture.replace(
    "  if (options.authenticated !== false && !accessToken) {\n",
    "  if (options.authenticated !== false && !accessToken && !options.allowAnonymousRetry) {\n"
  );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": weakenedMobileClient,
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.ts must clear mobile tokens and notify auth expiry when an authenticated request has no access token."
  ]);
});

test("rejects admin API clients without fail-soft token storage helpers", () => {
  const failSoftReadHelper =
    "function readAdminStorageItem(key: string, storage: Pick<Storage, 'getItem'>) { try { return storage.getItem(key); } catch { return null; } }";
  const failSoftWriteHelper =
    "function writeAdminStorageItem(key: string, value: string, storage: Pick<Storage, 'setItem'>) { try { storage.setItem(key, value); return true; } catch { return false; } }";
  const failSoftRemoveHelper =
    "function removeAdminStorageItem(key: string, storage: Pick<Storage, 'removeItem'>) { try { storage.removeItem(key); return true; } catch { return false; } }";
  const weakenedAdminClient = frontendApiClientFixture
    .replace(
      failSoftReadHelper,
      "function readAdminStorageItem(key: string, storage: Pick<Storage, 'getItem'>) { return storage.getItem(key); }"
    )
    .replace(
      failSoftWriteHelper,
      "function writeAdminStorageItem(key: string, value: string, storage: Pick<Storage, 'setItem'>) { storage.setItem(key, value); return true; }"
    )
    .replace(
      failSoftRemoveHelper,
      "function removeAdminStorageItem(key: string, storage: Pick<Storage, 'removeItem'>) { storage.removeItem(key); return true; }"
    );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": frontendApiClientFixture,
    "admin/src/api/client.ts": weakenedAdminClient
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "admin/src/api/client.ts must fail closed when admin token storage reads throw.",
    "admin/src/api/client.ts must report failed admin token storage writes without throwing raw browser errors.",
    "admin/src/api/client.ts must ignore browser token storage removal failures."
  ]);
});

test("rejects admin API clients that access browser token storage directly by default", () => {
  const storageResolver =
    "function resolveAdminTokenStorage(): Storage | null {\n" +
    "  try {\n" +
    "    return window.localStorage;\n" +
    "  } catch {\n" +
    "    return null;\n" +
    "  }\n" +
    "}\n";
  const weakenedAdminClient = frontendApiClientFixture
    .replace(storageResolver, "")
    .replaceAll("= resolveAdminTokenStorage()", "= localStorage")
    .replace("  if (!storage) {\n    return false;\n  }\n", "")
    .replace("  if (!storage) {\n    throw new ApiError('Admin session could not be stored.', 0, 'admin_storage_unavailable');\n  }\n", "")
    .replace("  if (!storage) {\n    return;\n  }\n", "");
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": frontendApiClientFixture,
    "admin/src/api/client.ts": weakenedAdminClient
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "admin/src/api/client.ts must fail closed when the admin token storage object is unavailable.",
    "admin/src/api/client.ts must fail closed before admin shell render when browser token storage access fails.",
    "admin/src/api/client.ts must turn unavailable browser token storage into a stable client error.",
    "admin/src/api/client.ts must ignore admin token cleanup when browser token storage access fails."
  ]);
});

test("rejects admin API clients without fail-soft auth-expired event dispatch", () => {
  const dispatchHelper =
    "function dispatchAdminAuthExpiredEvent() {\n" +
    "  try {\n" +
    "    window.dispatchEvent(new Event(adminAuthExpiredEvent));\n" +
    "    return true;\n" +
    "  } catch {\n" +
    "    return false;\n" +
    "  }\n" +
    "}\n";
  const weakenedAdminClient = frontendApiClientFixture
    .replace("  dispatchAdminAuthExpiredEvent();", "  window.dispatchEvent(new Event(adminAuthExpiredEvent));")
    .replace(dispatchHelper, "");
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": frontendApiClientFixture,
    "admin/src/api/client.ts": weakenedAdminClient
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "admin/src/api/client.ts must clear the admin session through the fail-soft auth-expired event dispatcher.",
    "admin/src/api/client.ts must fail soft when admin auth-expired event dispatch fails."
  ]);
});

test("rejects admin API clients without fail-soft auth-expired listener subscriptions", () => {
  const subscriptionHelper =
    "export function subscribeToAdminAuthExpired(listener: () => void) {\n" +
    "  try {\n" +
    "    window.addEventListener(adminAuthExpiredEvent, listener);\n" +
    "  } catch {\n" +
    "    return () => undefined;\n" +
    "  }\n" +
    "  return () => {\n" +
    "    try {\n" +
    "      window.removeEventListener(adminAuthExpiredEvent, listener);\n" +
    "    } catch {\n" +
    "      return undefined;\n" +
    "    }\n" +
    "  };\n" +
    "}\n";
  const weakenedAdminClient = frontendApiClientFixture
    .replace(subscriptionHelper, "")
    .replace(
      "function dispatchAdminAuthExpiredEvent() {",
      "export function subscribeToAdminAuthExpired(listener: () => void) { window.addEventListener(adminAuthExpiredEvent, listener); return () => window.removeEventListener(adminAuthExpiredEvent, listener); }\nfunction dispatchAdminAuthExpiredEvent() {"
    );
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.ts": frontendApiClientFixture,
    "admin/src/api/client.ts": weakenedAdminClient
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "admin/src/api/client.ts must fail soft when admin auth-expired listener registration or cleanup fails."
  ]);
});

test("rejects direct admin auth-expired browser subscriptions outside the client", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "admin/src/api/client.ts": frontendApiClientFixture,
    "admin/src/main.tsx":
      "import { adminAuthExpiredEvent } from './api/client';\nwindow.addEventListener(adminAuthExpiredEvent, () => undefined);\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "admin/src/main.tsx subscribes to admin auth-expired browser events directly; use subscribeToAdminAuthExpired."
  ]);
});

test("rejects admin shells that reload without fail-soft handling", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "admin/src/api/client.ts": frontendApiClientFixture,
    "admin/src/components/AdminShell.tsx":
      "import { clearAdminSession } from '../api/client';\nasync function logoutAdmin() { try {} finally { clearAdminSession(); window.location.reload(); } }\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "admin/src/components/AdminShell.tsx must clear the local admin session before awaiting server logout and route logout reload through the fail-soft reload helper.",
    "admin/src/components/AdminShell.tsx must fail soft when browser logout reload fails."
  ]);
});

test("rejects admin logout that waits for the server before clearing local session", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "admin/src/api/client.ts": frontendApiClientFixture,
    "admin/src/components/AdminShell.tsx":
      "import { clearAdminSession, getStoredAdminRefreshToken } from '../api/client';\n" +
      "import { logout } from '../api/adminApi';\n" +
      "async function logoutAdmin() {\n" +
      "  const refreshToken = getStoredAdminRefreshToken();\n" +
      "  try { if (refreshToken) { await logout(refreshToken); } }\n" +
      "  finally { clearAdminSession(); reloadAdminWindow(); }\n" +
      "}\n" +
      "function reloadAdminWindow() { try { window.location.reload(); return true; } catch { return false; } }\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "admin/src/components/AdminShell.tsx must clear the local admin session before awaiting server logout and route logout reload through the fail-soft reload helper."
  ]);
});

test("rejects mobile session modules without fail-soft secure storage helpers", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/session.ts": [
      "import * as SecureStore from 'expo-secure-store';",
      "const accessTokenKey = 'access_token';",
      "const refreshTokenKey = 'refresh_token';",
      "export async function storeTokens(input: { accessToken: string; refreshToken: string }) {",
      "  await SecureStore.setItemAsync(accessTokenKey, input.accessToken);",
      "  await SecureStore.setItemAsync(refreshTokenKey, input.refreshToken);",
      "}",
      "export async function clearTokens() {",
      "  await SecureStore.deleteItemAsync(accessTokenKey);",
      "  await SecureStore.deleteItemAsync(refreshTokenKey);",
      "}",
      "async function getStoredAuthToken(key: string) {",
      "  const token = await SecureStore.getItemAsync(key);",
      "  if (token === null) { return null; }",
      "  await SecureStore.deleteItemAsync(key);",
      "  return null;",
      "}",
      "export function notifyAuthenticationExpired() {",
      "  authenticationExpiredListeners.forEach((listener) => { listener(); });",
      "}",
      ""
    ].join("\n"),
    "admin/src/api/client.ts": frontendApiClientFixture
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/session.ts must fail closed when secure token storage reads throw.",
    "mobile/src/shared/api/session.ts must report failed secure token storage writes without leaking raw platform errors.",
    "mobile/src/shared/api/session.ts must ignore secure token storage removal failures.",
    "mobile/src/shared/api/session.ts must clear secure tokens through fail-soft storage helpers.",
    "mobile/src/shared/api/session.ts must read and clean secure tokens through fail-soft storage helpers.",
    "mobile/src/shared/api/session.ts must clear partial secure tokens and throw a stable error when secure token writes fail.",
    "mobile/src/shared/api/session.ts must isolate failing authentication-expired listeners."
  ]);
});

test("rejects admin token access outside the shared API client", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "admin/src/api/client.ts": frontendApiClientFixture,
    "admin/src/components/AdminShell.tsx":
      [
        "export function AdminShell() { localStorage.getItem('admin_refresh_token'); return null; }",
        "async function logoutAdmin() {",
        "  const refreshToken = getStoredAdminRefreshToken();",
        "  clearAdminSession();",
        "  try {",
        "    if (refreshToken) { await logout(refreshToken); }",
        "  } finally {",
        "    reloadAdminWindow();",
        "  }",
        "}",
        "function reloadAdminWindow() {",
        "  try {",
        "    window.location.reload();",
        "    return true;",
        "  } catch {",
        "    return false;",
        "  }",
        "}",
        ""
      ].join("\n"),
    "admin/src/components/LoginPanel.tsx":
      "import { adminAccessTokenKey } from '../api/client';\nexport function LoginPanel() { localStorage.setItem(adminAccessTokenKey, 'token'); return null; }\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "admin/src/components/AdminShell.tsx accesses admin token storage directly; use shared admin token helpers from the API client.",
    "admin/src/components/LoginPanel.tsx accesses admin token storage directly; use shared admin token helpers from the API client."
  ]);
});

test("allows Expo route default exports and rejects other frontend defaults", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/app/index.tsx": "export default function Route() { return null; }\n",
    "mobile/src/components/Card.tsx": "export default function Card() { return null; }\n",
    "admin/src/App.tsx": "export default function App() { return null; }\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/components/Card.tsx uses a default export outside Expo route files.",
    "admin/src/App.tsx uses a default export outside Expo route files."
  ]);
});

test("rejects production React class components", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/components/LegacyCard.tsx":
      "import React from 'react';\nexport class LegacyCard extends React.Component { render() { return null; } }\n",
    "admin/src/components/LegacyPanel.tsx":
      "import { PureComponent } from 'react';\nexport class LegacyPanel extends PureComponent { render() { return null; } }\n",
    "admin/src/api/errors.ts": "export class ApiError extends Error {}\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/components/LegacyCard.tsx uses a production React class component.",
    "admin/src/components/LegacyPanel.tsx uses a production React class component."
  ]);
});

test("keeps non-layout Expo route files thin", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/app/index.tsx":
      "import { DiscoveryScreen } from '@/modules/discovery/screens/DiscoveryScreen';\nexport default function Route() { return <DiscoveryScreen />; }\n",
    "mobile/src/app/place/[placeId].tsx":
      "import { useLocalSearchParams } from 'expo-router';\nimport { EmptyState } from '@/shared/ui/EmptyState';\nimport { PlaceDetailsScreen } from '@/modules/places/screens/PlaceDetailsScreen';\nexport default function Route() { const params = useLocalSearchParams(); return params.placeId ? <PlaceDetailsScreen placeId={String(params.placeId)} /> : <EmptyState title='Missing' />; }\n",
    "mobile/src/app/saved.tsx":
      "import { useEffect } from 'react';\nimport { getSavedPlaces } from '@/modules/saved/saved.api';\nexport default function Route() { useEffect(() => { void getSavedPlaces(); }, []); return null; }\n",
    "mobile/src/app/_layout.tsx":
      "import { useEffect } from 'react';\nimport { useAuthStore } from '@/modules/auth/auth.store';\nexport default function Layout() { useEffect(() => {}, []); return null; }\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/app/saved.tsx imports business or data-access modules directly instead of composing screens.",
    "mobile/src/app/saved.tsx contains route-level business logic instead of delegating to a screen."
  ]);
});

test("ignores frontend test files and declarations", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/api.test.ts": "const value: any = null; export default value;\n",
    "mobile/src/types.d.ts": "export type Loose = any;\n",
    "admin/src/client.spec.ts": "const value: any = null; export default value;\n"
  });

  assert.deepEqual(validateStaticArchitecture({ root }), []);
});

test("rejects frontend API client tests without JSON response content types", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/clientRefresh.test.ts": [
      "function jsonResponse(status: number, body?: unknown): Response {",
      "  return {",
      "    ok: status >= 200 && status < 300,",
      "    status,",
      "    headers: { get: jest.fn(() => null) },",
      "    arrayBuffer: jest.fn(async () => bytesFor(await text())),",
      "    text: jest.fn(async () => JSON.stringify(body))",
      "  } as unknown as Response;",
      "}",
      "function bytesFor(value: string) {",
      "  return new TextEncoder().encode(value).buffer as ArrayBuffer;",
      "}",
      ""
    ].join("\n")
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/clientRefresh.test.ts must set application/json Content-Type on mocked JSON API responses."
  ]);
});

test("rejects frontend API client tests without byte-backed JSON responses", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/clientRefresh.test.ts": [
      "function jsonResponse(status: number, body?: unknown): Response {",
      "  return responseWithText(status, jest.fn(async () => JSON.stringify(body)), \"application/json\");",
      "}",
      "function responseWithText(status: number, text: () => Promise<string>, contentType: string) {",
      "  return {",
      "    ok: status >= 200 && status < 300,",
      "    status,",
      "    headers: { get: jest.fn((name: string) => name.toLowerCase() === \"content-type\" ? contentType : null) },",
      "    text",
      "  } as unknown as Response;",
      "}",
      ""
    ].join("\n")
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/clientRefresh.test.ts must back mocked JSON API responses with arrayBuffer bytes."
  ]);
});

test("rejects frontend API client tests without transport failure coverage", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/shared/api/client.test.ts": [
      "function jsonResponse(status: number, body?: unknown): Response {",
      "  return responseWithText(status, jest.fn(async () => JSON.stringify(body)), \"application/json\");",
      "}",
      "function responseWithText(status: number, text: () => Promise<string>, contentType: string) {",
      "  return {",
      "    ok: status >= 200 && status < 300,",
      "    status,",
      "    headers: { get: jest.fn((name: string) => name.toLowerCase() === \"content-type\" ? contentType : null) },",
      "    arrayBuffer: jest.fn(async () => bytesFor(await text())),",
      "    text",
      "  } as unknown as Response;",
      "}",
      "function bytesFor(value: string) {",
      "  return new TextEncoder().encode(value).buffer as ArrayBuffer;",
      "}",
      ""
    ].join("\n")
  });

  assert.deepEqual(validateStaticArchitecture({ root }), [
    "mobile/src/shared/api/client.test.ts must cover API timeout and network fetch failures."
  ]);
});

function fixtureRoot(files) {
  const root = mkdtempSync(join(tmpdir(), "places-static-"));
  for (const [relativePath, text] of Object.entries(files)) {
    const absolutePath = join(root, relativePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, text);
  }
  ensureDirectory(join(root, "backend/app"));
  ensureDirectory(join(root, "mobile/src"));
  ensureDirectory(join(root, "admin/src"));
  return root;
}

function ensureDirectory(path) {
  mkdirSync(path, { recursive: true });
}
