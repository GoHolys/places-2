#!/usr/bin/env node

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_LATITUDE = 32.0853;
const DEFAULT_LONGITUDE = 34.7818;
const DEFAULT_RADIUS_METERS = 2500;
const DEFAULT_LIMIT = 10;
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_MAX_DATA_FRESHNESS_HOURS = 72;
const MAX_FUTURE_FRESHNESS_SKEW_MS = 5 * 60 * 1000;
const MAX_JSON_RESPONSE_BYTES = 1 * 1024 * 1024;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_DISCOVERY_CATEGORIES = 12;
const MAX_DISCOVERY_CATEGORY_CHARS = 80;
const MAX_RESPONSE_CATEGORY_LABELS = 50;
const MAX_RESPONSE_CATEGORY_LABEL_CHARS = 80;
const MAX_RECOMMENDATION_REASON_CHARS = 300;
const MAX_DETAIL_PHOTOS = 20;
const MAX_PHOTO_NAME_CHARS = 512;
const MAX_PHOTO_ATTRIBUTION_CHARS = 500;
const MAX_LANGUAGE_CODE_CHARS = 8;
const MAX_PHONE_NUMBER_CHARS = 40;
const PHONE_NUMBER_PATTERN = /^\+?[0-9][0-9 .()-]*$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);
const DISCOVERY_SOURCES = new Set(["cache", "database", "database_provider_refreshed"]);
const BUDGET_VALUES = new Set(["free", "budget", "mid_range", "premium"]);
const IMAGE_MEDIA_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,4})?$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

if (isMainModule(import.meta.url)) {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printHelp();
    process.exit(0);
  }

  main().catch((error) => {
    console.error(`smoke_error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}

async function main() {
  const config = readConfig();
  const baseUrl = config.baseUrl.toString();

  await assertHealth(config);
  await assertReadiness(config);
  const discovery = await assertDiscovery(config);
  const firstPlace = discovery.results[0];
  const detail = await assertPlaceDetail(config, firstPlace.place_id);

  if (config.fetchPhoto) {
    await assertPhotoFetch(config, detail);
  }

  console.log(
    [
      "smoke_ok",
      `api=${baseUrl.replace(/\/$/, "")}`,
      `source=${discovery.source}`,
      `results=${discovery.results.length}`,
      `place_id=${firstPlace.place_id}`,
    ].join(" "),
  );
}

export function readConfig(env = process.env) {
  const apiBaseUrl = env.SMOKE_API_BASE_URL || env.API_BASE_URL;
  if (!apiBaseUrl) {
    throw new Error("Set SMOKE_API_BASE_URL or API_BASE_URL to the backend API base URL.");
  }
  const allowInsecure = readBoolean(env, "SMOKE_ALLOW_INSECURE", false);
  const baseUrl = parseApiBaseUrl(apiBaseUrl, allowInsecure);
  const limit = readInteger(env, "SMOKE_LIMIT", DEFAULT_LIMIT, { min: 1, max: 50 });
  const minResults = readInteger(env, "SMOKE_MIN_RESULTS", 1, { min: 1, max: 50 });
  if (minResults > limit) {
    throw new Error("SMOKE_MIN_RESULTS cannot be greater than SMOKE_LIMIT.");
  }
  return {
    baseUrl,
    allowInsecure,
    timeoutMs: readInteger(env, "SMOKE_TIMEOUT_MS", DEFAULT_TIMEOUT_MS, {
      min: 1000,
      max: 120000,
    }),
    latitude: readNumber(env, "SMOKE_LATITUDE", DEFAULT_LATITUDE, { min: -90, max: 90 }),
    longitude: readNumber(env, "SMOKE_LONGITUDE", DEFAULT_LONGITUDE, { min: -180, max: 180 }),
    radiusMeters: readInteger(env, "SMOKE_RADIUS_METERS", DEFAULT_RADIUS_METERS, {
      min: 100,
      max: 50000,
    }),
    limit,
    minResults,
    languageCode: normalizeLanguageCode(env.SMOKE_LANGUAGE_CODE || "en"),
    maxDataFreshnessHours: readInteger(
      env,
      "SMOKE_MAX_DATA_FRESHNESS_HOURS",
      DEFAULT_MAX_DATA_FRESHNESS_HOURS,
      { min: 1, max: 720 },
    ),
    nowMs: Date.now(),
    filters: readDiscoveryFilters(env),
    requireProviderRefresh: readBoolean(env, "SMOKE_REQUIRE_PROVIDER_REFRESH", false),
    requirePhoto: readBoolean(env, "SMOKE_REQUIRE_PHOTO", false),
    fetchPhoto: readBoolean(env, "SMOKE_FETCH_PHOTO", false),
  };
}

export function parseApiBaseUrl(value, allowInsecure) {
  const normalized = value.trim().replace(/\/+$/, "");
  if (!normalized || /[\s@]/.test(normalized)) {
    throw new Error(
      "SMOKE_API_BASE_URL/API_BASE_URL must be a valid HTTP(S) URL without " +
        "whitespace, credentials, path prefixes, query strings, or fragments.",
    );
  }
  let url;
  try {
    url = new URL(normalized);
  } catch {
    throw new Error("SMOKE_API_BASE_URL/API_BASE_URL must be an absolute HTTP(S) URL.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "SMOKE_API_BASE_URL/API_BASE_URL must be a valid HTTP(S) URL without " +
        "whitespace, credentials, path prefixes, query strings, or fragments.",
    );
  }
  if (url.protocol !== "https:" && !allowInsecure && !isLocalHost(url.hostname)) {
    throw new Error(
      "Smoke checks against non-local HTTP require SMOKE_ALLOW_INSECURE=true. " +
        "Use HTTPS for staging and production.",
    );
  }
  if (!isLocalHost(url.hostname) && !isPublicHost(url.hostname)) {
    throw new Error(
      "SMOKE_API_BASE_URL/API_BASE_URL must use a valid public host outside local smoke runs.",
    );
  }
  if (!url.pathname.endsWith("/")) {
    url.pathname = `${url.pathname}/`;
  }
  return url;
}

function isLocalHost(hostname) {
  return LOCAL_HOSTS.has(normalizeHost(hostname));
}

function isPublicHost(hostname) {
  const normalized = normalizeHost(hostname);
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

function normalizeHost(hostname) {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

function isPrivateIpv4Address(hostname) {
  if (!isIpv4Address(hostname)) {
    return false;
  }
  const parsedOctets = hostname.split(".").map((octet) => Number(octet));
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

function isIpv4Address(hostname) {
  const octets = hostname.split(".");
  if (octets.length !== 4 || octets.some((octet) => !/^[0-9]{1,3}$/.test(octet))) {
    return false;
  }
  return octets.every((octet) => {
    const parsed = Number(octet);
    return parsed >= 0 && parsed <= 255;
  });
}

function isPrivateIpv6Address(hostname) {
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

function isValidDnsHostname(hostname) {
  if (
    hostname.length === 0 ||
    hostname.length > 253 ||
    !hostname.includes(".") ||
    /\s/.test(hostname)
  ) {
    return false;
  }
  const labels = hostname.split(".");
  return labels.every(isValidDnsLabel) && /[a-z]/.test(labels.at(-1) || "");
}

function isValidDnsLabel(label) {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
}

function readDiscoveryFilters(env) {
  const filters = {};
  const categories = readCsv(env, "SMOKE_CATEGORIES");
  if (categories.length > 0) {
    filters.categories = validateDiscoveryCategories(categories);
  }
  if (env.SMOKE_OPEN_NOW !== undefined) {
    filters.open_now = readBoolean(env, "SMOKE_OPEN_NOW", false);
  }
  if (env.SMOKE_WALKABLE !== undefined) {
    filters.walkable = readBoolean(env, "SMOKE_WALKABLE", false);
  }
  if (env.SMOKE_BUDGET !== undefined && env.SMOKE_BUDGET !== "") {
    filters.budget = validateBudget(env.SMOKE_BUDGET);
  }
  if (env.SMOKE_MIN_RATING !== undefined && env.SMOKE_MIN_RATING !== "") {
    filters.min_rating = readNumber(env, "SMOKE_MIN_RATING", undefined, { min: 0, max: 5 });
  }
  return filters;
}

async function assertHealth(config) {
  const response = await requestJson(config, "health", {
    method: "GET",
    label: "health",
  });
  if (response.status !== "ok") {
    throw new Error("/health did not return { status: \"ok\" }.");
  }
  console.log("smoke_step_ok health");
}

async function assertReadiness(config) {
  const response = await requestJson(config, "ready", {
    method: "GET",
    label: "readiness",
  });
  if (response.status !== "ready") {
    throw new Error("/ready did not return { status: \"ready\" }.");
  }
  console.log("smoke_step_ok readiness");
}

async function assertDiscovery(config) {
  const body = {
    latitude: config.latitude,
    longitude: config.longitude,
    radius_meters: config.radiusMeters,
    filters: config.filters,
    limit: config.limit,
    language_code: config.languageCode,
  };
  const response = await requestJson(config, "discovery/nearby", {
    method: "POST",
    label: "discovery",
    body,
  });
  assertDiscoveryResponse(config, response);
  console.log(
    `smoke_step_ok discovery source=${response.source} results=${response.results.length}`,
  );
  return response;
}

export function assertDiscoveryResponse(config, response) {
  if (!Array.isArray(response.results)) {
    throw new Error("/discovery/nearby response must include a results array.");
  }
  if (response.results.length < config.minResults) {
    throw new Error(
      `/discovery/nearby returned ${response.results.length} results; ` +
        `expected at least ${config.minResults}.`,
    );
  }
  if (!DISCOVERY_SOURCES.has(response.source)) {
    throw new Error(`/discovery/nearby returned invalid source: ${response.source}.`);
  }
  if (response.stale !== false) {
    throw new Error("/discovery/nearby returned stale discovery results.");
  }
  if (config.requireProviderRefresh && response.source !== "database_provider_refreshed") {
    throw new Error(
      "SMOKE_REQUIRE_PROVIDER_REFRESH=true requires source=database_provider_refreshed; " +
        `received ${response.source}.`,
    );
  }
  const seenPlaceIds = new Set();
  response.results.forEach((place, index) => {
    assertPlaceSummary(config, place, index);
    if (seenPlaceIds.has(place.place_id)) {
      throw new Error(`/discovery/nearby returned duplicate place_id: ${place.place_id}.`);
    }
    seenPlaceIds.add(place.place_id);
  });
  if (
    config.requirePhoto &&
    response.results.every((place) => !isNonEmptyString(place.photo_url))
  ) {
    throw new Error("SMOKE_REQUIRE_PHOTO=true requires at least one result with photo_url.");
  }
  return response;
}

async function assertPlaceDetail(config, placeId) {
  const response = await requestJson(config, `places/${encodeURIComponent(placeId)}`, {
    method: "GET",
    label: "place detail",
  });
  assertPlaceDetailResponse(config, response, placeId);
  console.log(`smoke_step_ok place_detail place_id=${placeId}`);
  return response;
}

export function assertPlaceDetailResponse(config, response, placeId) {
  if (response.place_id !== placeId) {
    throw new Error(`/places/${placeId} returned a mismatched place_id.`);
  }
  assertFiniteCoordinate(response.latitude, -90, 90, "detail.latitude");
  assertFiniteCoordinate(response.longitude, -180, 180, "detail.longitude");
  if (!isNonEmptyString(response.name)) {
    throw new Error("place detail name must be a non-empty string.");
  }
  assertCategoryLabels(response.category_labels, "place detail");
  if (!isNonEmptyString(response.data_freshness_at)) {
    throw new Error("place detail must include data_freshness_at.");
  }
  const dataFreshnessMs = Date.parse(response.data_freshness_at);
  if (Number.isNaN(dataFreshnessMs)) {
    throw new Error("place detail data_freshness_at must be an ISO datetime.");
  }
  assertDetailDataFreshness(dataFreshnessMs, config);
  if (!Array.isArray(response.photos)) {
    throw new Error("place detail photos must be an array.");
  }
  if (response.photos.length > MAX_DETAIL_PHOTOS) {
    throw new Error(`place detail photos can include at most ${MAX_DETAIL_PHOTOS} items.`);
  }
  if (isNonEmptyString(response.website_uri)) {
    assertResponseUrl(config, response.website_uri, "place detail website_uri");
  }
  if (isNonEmptyString(response.phone_number)) {
    assertPhoneNumber(response.phone_number, "place detail phone_number");
  }
  response.photos.forEach((photo, index) => {
    assertDetailPhoto(config, photo, index);
  });
  return response;
}

function assertDetailDataFreshness(timestampMs, config) {
  const nowMs = Number.isFinite(config.nowMs) ? config.nowMs : Date.now();
  const maxAgeHours = Number.isFinite(config.maxDataFreshnessHours)
    ? config.maxDataFreshnessHours
    : DEFAULT_MAX_DATA_FRESHNESS_HOURS;
  if (timestampMs > nowMs + MAX_FUTURE_FRESHNESS_SKEW_MS) {
    throw new Error("place detail data_freshness_at must not be in the future.");
  }
  if (nowMs - timestampMs > maxAgeHours * 60 * 60 * 1000) {
    throw new Error(
      `place detail data_freshness_at must be within ${maxAgeHours} hours for smoke.`,
    );
  }
}

function assertDetailPhoto(config, photo, index) {
  if (typeof photo !== "object" || photo === null || Array.isArray(photo)) {
    throw new Error(`detail photo ${index} must be an object.`);
  }
  if (!isBoundedString(photo.name, MAX_PHOTO_NAME_CHARS)) {
    throw new Error(
      `detail photo ${index} must include a name up to ${MAX_PHOTO_NAME_CHARS} characters.`,
    );
  }
  if (!isNonEmptyString(photo.url)) {
    throw new Error(`detail photo ${index} must include a URL.`);
  }
  assertResponseUrl(config, photo.url, `detail photo ${index} url`);
  if (photo.width_px !== null && photo.width_px !== undefined) {
    assertIntegerRange(photo.width_px, 1, Number.MAX_SAFE_INTEGER, `detail photo ${index} width_px`);
  }
  if (photo.height_px !== null && photo.height_px !== undefined) {
    assertIntegerRange(
      photo.height_px,
      1,
      Number.MAX_SAFE_INTEGER,
      `detail photo ${index} height_px`,
    );
  }
  if (
    photo.attribution !== null &&
    photo.attribution !== undefined &&
    (typeof photo.attribution !== "string" ||
      photo.attribution.length > MAX_PHOTO_ATTRIBUTION_CHARS)
  ) {
    throw new Error(
      `detail photo ${index} attribution must be a string up to ` +
        `${MAX_PHOTO_ATTRIBUTION_CHARS} characters.`,
    );
  }
  if (photo.attribution_uri !== null && photo.attribution_uri !== undefined) {
    if (!isNonEmptyString(photo.attribution_uri)) {
      throw new Error(`detail photo ${index} attribution_uri must be a non-empty URL.`);
    }
    assertResponseUrl(config, photo.attribution_uri, `detail photo ${index} attribution_uri`);
  }
}

async function assertPhotoFetch(config, detail) {
  const photo = detail.photos.find((candidate) => isNonEmptyString(candidate?.url));
  if (!photo) {
    throw new Error("SMOKE_FETCH_PHOTO=true requires a place detail photo URL.");
  }
  const photoUrl = assertResponseUrl(config, photo.url, "photo url");
  const response = await fetchWithTimeout(photoUrl.toString(), { method: "GET" }, config.timeoutMs);
  const responseText = `${response.status} ${response.statusText}`;
  if (!response.ok) {
    throw new Error(`photo proxy returned HTTP ${responseText}.`);
  }
  const mediaType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (!IMAGE_MEDIA_TYPES.has(mediaType)) {
    throw new Error(`photo proxy returned unsupported content-type: ${mediaType || "missing"}.`);
  }
  const payloadBytes = await readBoundedResponseByteLength(
    response,
    "photo proxy",
    MAX_PHOTO_BYTES,
  );
  if (payloadBytes === 0) {
    throw new Error("photo proxy returned an empty image payload.");
  }
  console.log(`smoke_step_ok photo bytes=${payloadBytes} media_type=${mediaType}`);
}

export function assertPlaceSummary(config, place, index) {
  if (!UUID_PATTERN.test(place.place_id || "")) {
    throw new Error(`result ${index} must include a UUID place_id.`);
  }
  if (!isNonEmptyString(place.name)) {
    throw new Error(`result ${index} must include a non-empty name.`);
  }
  if (!Array.isArray(place.category_labels)) {
    throw new Error(`result ${index} must include category_labels array.`);
  }
  assertCategoryLabels(place.category_labels, `result ${index}`);
  assertFiniteCoordinate(place.latitude, -90, 90, `result ${index} latitude`);
  assertFiniteCoordinate(place.longitude, -180, 180, `result ${index} longitude`);
  assertIntegerRange(
    place.distance_meters,
    0,
    config.radiusMeters,
    `result ${index} distance_meters`,
  );
  if (config.filters?.open_now === true && place.is_open_now !== true) {
    throw new Error(`result ${index} must be open now when SMOKE_OPEN_NOW=true.`);
  }
  if (place.score !== null && place.score !== undefined) {
    assertNumberRange(place.score, 0, 1, "score");
  } else {
    throw new Error(`result ${index} must include a ranking score.`);
  }
  if (!isBoundedString(place.reason, MAX_RECOMMENDATION_REASON_CHARS)) {
    throw new Error(
      `result ${index} must include a recommendation reason up to ` +
        `${MAX_RECOMMENDATION_REASON_CHARS} characters.`,
    );
  }
  if (isNonEmptyString(place.photo_url)) {
    assertResponseUrl(config, place.photo_url, `result ${index} photo_url`);
  }
  if (isNonEmptyString(place.photo_attribution_uri)) {
    assertResponseUrl(config, place.photo_attribution_uri, `result ${index} photo_attribution_uri`);
  }
}

function assertCategoryLabels(labels, label) {
  if (!Array.isArray(labels)) {
    throw new Error(`${label} must include category_labels array.`);
  }
  if (labels.length === 0) {
    throw new Error(`${label} must include at least one category label.`);
  }
  if (labels.length > MAX_RESPONSE_CATEGORY_LABELS) {
    throw new Error(`${label} can include at most ${MAX_RESPONSE_CATEGORY_LABELS} category labels.`);
  }
  labels.forEach((categoryLabel, index) => {
    if (!isBoundedString(categoryLabel, MAX_RESPONSE_CATEGORY_LABEL_CHARS)) {
      throw new Error(
        `${label} category label ${index} must be a non-empty string up to ` +
          `${MAX_RESPONSE_CATEGORY_LABEL_CHARS} characters.`,
      );
    }
  });
}

function assertPhoneNumber(value, label) {
  if (
    typeof value !== "string" ||
    value.length > MAX_PHONE_NUMBER_CHARS ||
    !PHONE_NUMBER_PATTERN.test(value)
  ) {
    throw new Error(`${label} must be a safe phone number.`);
  }
  const digitCount = value.replace(/\D/g, "").length;
  if (digitCount < 3 || digitCount > 20) {
    throw new Error(`${label} must include between 3 and 20 digits.`);
  }
}

async function requestJson(config, path, options) {
  const response = await fetchWithTimeout(
    new URL(path, config.baseUrl).toString(),
    {
      method: options.method,
      headers: options.body ? { "content-type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
    },
    config.timeoutMs,
  );
  return readJsonResponse(response, options.label);
}

export async function readJsonResponse(response, label) {
  assertJsonContentType(response.headers.get("content-type"), label);
  const text = await readBoundedResponseText(response, label, MAX_JSON_RESPONSE_BYTES);
  if (!response.ok) {
    throw new Error(`${label} returned HTTP ${response.status}: ${text.slice(0, 500)}`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${label} did not return valid JSON: ${message}`);
  }
}

function assertJsonContentType(value, label) {
  const mediaType = value?.split(";", 1)[0].trim().toLowerCase();
  if (mediaType !== "application/json" && !mediaType?.endsWith("+json")) {
    throw new Error(`${label} returned non-JSON content-type: ${mediaType || "missing"}.`);
  }
}

async function readBoundedResponseText(response, label, maxBytes) {
  if (declaredResponseTooLarge(response.headers.get("content-length"), maxBytes)) {
    throw new Error(`${label} returned a JSON response above the configured byte cap.`);
  }
  if (!response.body) {
    const payload = await response.arrayBuffer();
    if (payload.byteLength > maxBytes) {
      throw new Error(`${label} returned an oversized JSON response.`);
    }
    return decodeJsonBytes(new Uint8Array(payload), label);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytesRead = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      bytesRead += value.byteLength;
      if (bytesRead > maxBytes) {
        await reader.cancel();
        throw new Error(`${label} returned an oversized JSON response.`);
      }
      text += decodeJsonChunk(decoder, value, label, { stream: true });
    }
    text += decodeJsonChunk(decoder, undefined, label);
  } finally {
    reader.releaseLock();
  }
  return text;
}

function decodeJsonBytes(bytes, label) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  return decodeJsonChunk(decoder, bytes, label);
}

function decodeJsonChunk(decoder, value, label, options) {
  try {
    return decoder.decode(value, options);
  } catch {
    throw new Error(`${label} returned invalid UTF-8 JSON response.`);
  }
}

export async function readBoundedResponseByteLength(response, label, maxBytes) {
  if (declaredResponseTooLarge(response.headers.get("content-length"), maxBytes)) {
    throw new Error(`${label} returned a response above the configured byte cap.`);
  }
  if (!response.body) {
    const payload = await response.arrayBuffer();
    if (payload.byteLength > maxBytes) {
      throw new Error(`${label} returned an oversized response payload.`);
    }
    return payload.byteLength;
  }

  const reader = response.body.getReader();
  let bytesRead = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      bytesRead += value.byteLength;
      if (bytesRead > maxBytes) {
        await reader.cancel();
        throw new Error(`${label} returned an oversized response payload.`);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return bytesRead;
}

function declaredResponseTooLarge(value, maxBytes) {
  if (!value) {
    return false;
  }
  const declaredBytes = Number(value.trim());
  return Number.isFinite(declaredBytes) && declaredBytes > maxBytes;
}

function textByteLength(value) {
  return new TextEncoder().encode(value).byteLength;
}

export async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, redirect: "manual", signal: controller.signal });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(`request timed out after ${timeoutMs}ms: ${url}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function readBoolean(env, name, fallback) {
  const value = env[name];
  if (value === undefined || value === "") {
    return fallback;
  }
  if (["1", "true", "yes", "on"].includes(value.toLowerCase())) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(value.toLowerCase())) {
    return false;
  }
  throw new Error(`${name} must be a boolean value.`);
}

function readNumber(env, name, fallback, { min, max }) {
  const rawValue = env[name];
  if (rawValue === undefined || rawValue === "") {
    if (fallback === undefined) {
      return undefined;
    }
    return fallback;
  }
  const value = Number(rawValue);
  assertNumberRange(value, min, max, name);
  return value;
}

function readInteger(env, name, fallback, { min, max }) {
  const value = readNumber(env, name, fallback, { min, max });
  assertIntegerRange(value, min, max, name);
  return value;
}

function readCsv(env, name) {
  return (env[name] || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function validateDiscoveryCategories(categories) {
  if (categories.length > MAX_DISCOVERY_CATEGORIES) {
    throw new Error(`SMOKE_CATEGORIES can include at most ${MAX_DISCOVERY_CATEGORIES} items.`);
  }
  const canonical = [];
  const seen = new Set();
  for (const category of categories) {
    if (category.length > MAX_DISCOVERY_CATEGORY_CHARS) {
      throw new Error(
        `SMOKE_CATEGORIES items can include at most ${MAX_DISCOVERY_CATEGORY_CHARS} characters.`,
      );
    }
    const normalized = category
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/_+/g, "_");
    if (!normalized) {
      throw new Error("SMOKE_CATEGORIES items must include at least one letter or number.");
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      canonical.push(normalized);
    }
  }
  return canonical.sort();
}

function validateBudget(value) {
  const normalized = value.trim();
  if (!BUDGET_VALUES.has(normalized)) {
    throw new Error(
      `SMOKE_BUDGET must be one of: ${Array.from(BUDGET_VALUES).join(", ")}.`,
    );
  }
  return normalized;
}

export function normalizeLanguageCode(value) {
  if (typeof value !== "string") {
    throw new Error("SMOKE_LANGUAGE_CODE must be a string.");
  }
  const normalized = value.trim().toLowerCase().replace(/_/g, "-");
  if (
    !normalized ||
    normalized.length > MAX_LANGUAGE_CODE_CHARS ||
    !LANGUAGE_CODE_PATTERN.test(normalized)
  ) {
    throw new Error("SMOKE_LANGUAGE_CODE must be a language tag such as 'en', 'he', or 'pt-br'.");
  }
  return normalized;
}

function assertNumberRange(value, min, max, label) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be a finite number between ${min} and ${max}.`);
  }
}

function assertIntegerRange(value, min, max, label) {
  assertNumberRange(value, min, max, label);
  if (!Number.isInteger(value)) {
    throw new Error(`${label} must be an integer.`);
  }
}

function assertFiniteCoordinate(value, min, max, label) {
  assertNumberRange(value, min, max, label);
}

export function assertResponseUrl(config, value, label) {
  if (/[\s@]/.test(value)) {
    throw new Error(`${label} must be a safe HTTP(S) URL.`);
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be an absolute HTTP(S) URL.`);
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password
  ) {
    throw new Error(`${label} must be a safe HTTP(S) URL.`);
  }
  if (url.protocol !== "https:" && !config.allowInsecure && !isLocalHost(url.hostname)) {
    throw new Error(`${label} must use HTTPS outside local or explicitly insecure smoke runs.`);
  }
  return url;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isBoundedString(value, maxLength) {
  return isNonEmptyString(value) && value.trim().length <= maxLength;
}

function printHelp() {
  console.log(`
Post-deploy API smoke test.

Required:
  SMOKE_API_BASE_URL or API_BASE_URL   Public backend API origin, with no path prefix.

Common options:
  SMOKE_LATITUDE                       Defaults to ${DEFAULT_LATITUDE}.
  SMOKE_LONGITUDE                      Defaults to ${DEFAULT_LONGITUDE}.
  SMOKE_RADIUS_METERS                  Defaults to ${DEFAULT_RADIUS_METERS}.
  SMOKE_LIMIT                          Defaults to ${DEFAULT_LIMIT}.
  SMOKE_MIN_RESULTS                    Defaults to 1; cannot exceed SMOKE_LIMIT.
  SMOKE_MAX_DATA_FRESHNESS_HOURS       Defaults to ${DEFAULT_MAX_DATA_FRESHNESS_HOURS}.
  SMOKE_LANGUAGE_CODE                  Defaults to en.
  SMOKE_CATEGORIES                     Comma-separated categories, canonicalized to slugs.
  SMOKE_OPEN_NOW                       true/false.
  SMOKE_REQUIRE_PROVIDER_REFRESH       Require discovery source=database_provider_refreshed.
  SMOKE_REQUIRE_PHOTO                  Require at least one discovery result with photo_url.
  SMOKE_FETCH_PHOTO                    Fetch one proxied photo URL and validate image bytes.
  SMOKE_ALLOW_INSECURE                 Allow public non-local HTTP API URLs.

Example:
  SMOKE_API_BASE_URL=https://api.example.com \\
  SMOKE_LATITUDE=32.0853 \\
  SMOKE_LONGITUDE=34.7818 \\
  node scripts/smoke-production-release.mjs

The smoke gate rejects launch-city recommendations that lack category labels,
in-radius distances, ranking scores, recommendation reasons, or unique place IDs.
`.trim());
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
