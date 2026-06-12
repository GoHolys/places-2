import test from "node:test";
import assert from "node:assert/strict";

import {
  assertDiscoveryResponse,
  assertPlaceDetailResponse,
  assertResponseUrl,
  assertPlaceSummary,
  fetchWithTimeout,
  normalizeLanguageCode,
  parseApiBaseUrl,
  readConfig,
  readBoundedResponseByteLength,
  readJsonResponse
} from "./smoke-production-release.mjs";

test("fetchWithTimeout disables automatic redirects for smoke requests", async (t) => {
  const originalFetch = globalThis.fetch;
  let observedOptions;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (_url, options) => {
    observedOptions = options;
    return new Response("", {
      status: 302,
      headers: { location: "https://api.example.com/redirected" }
    });
  };

  const response = await fetchWithTimeout(
    "https://api.example.com/health",
    { method: "GET", redirect: "follow" },
    1000
  );

  assert.equal(response.status, 302);
  assert.equal(observedOptions.redirect, "manual");
  assert.equal(observedOptions.method, "GET");
  assert.ok(observedOptions.signal instanceof AbortSignal);
});

test("readConfig normalizes smoke inputs before API requests", () => {
  const config = readConfig({
    SMOKE_API_BASE_URL: "https://api.example.com",
    SMOKE_LANGUAGE_CODE: " PT_BR ",
    SMOKE_CATEGORIES: " Culture!, food, culture ",
    SMOKE_BUDGET: "mid_range",
    SMOKE_OPEN_NOW: "true",
    SMOKE_WALKABLE: "false",
    SMOKE_MIN_RATING: "4.5",
    SMOKE_MAX_DATA_FRESHNESS_HOURS: "48"
  });

  assert.equal(config.baseUrl.toString(), "https://api.example.com/");
  assert.equal(config.languageCode, "pt-br");
  assert.equal(config.maxDataFreshnessHours, 48);
  assert.deepEqual(config.filters, {
    categories: ["culture", "food"],
    budget: "mid_range",
    open_now: true,
    walkable: false,
    min_rating: 4.5
  });
});

test("readJsonResponse bounds smoke API JSON bodies before parsing", async () => {
  assert.deepEqual(
    await readJsonResponse(
      new Response('{"status":"ok"}', { headers: { "content-type": "application/json" } }),
      "health"
    ),
    { status: "ok" }
  );

  await assert.rejects(
    () =>
      readJsonResponse(
        new Response("{}", {
          headers: {
            "content-length": String(1 * 1024 * 1024 + 1),
            "content-type": "application/json"
          }
        }),
        "discovery"
      ),
    /configured byte cap/
  );

  await assert.rejects(
    () =>
      readJsonResponse(
        new Response("x".repeat(1 * 1024 * 1024 + 1), {
          headers: { "content-type": "application/json" }
        }),
        "discovery"
      ),
    /oversized JSON response/
  );
});

test("readJsonResponse requires JSON content-type from smoke API responses", async () => {
  await assert.rejects(
    () => readJsonResponse(new Response('{"status":"ok"}'), "health"),
    /non-JSON content-type/
  );
  await assert.rejects(
    () =>
      readJsonResponse(
        new Response("<html></html>", { headers: { "content-type": "text/html" } }),
        "health"
      ),
    /non-JSON content-type: text\/html/
  );
  assert.deepEqual(
    await readJsonResponse(
      new Response('{"status":"ok"}', { headers: { "content-type": "application/problem+json" } }),
      "health"
    ),
    { status: "ok" }
  );
});

test("readJsonResponse rejects invalid UTF-8 JSON response bytes", async () => {
  await assert.rejects(
    () =>
      readJsonResponse(
        new Response(new Uint8Array([0xff]), {
          headers: { "content-type": "application/json" }
        }),
        "discovery"
      ),
    /invalid UTF-8 JSON response/
  );
});

test("readBoundedResponseByteLength caps smoke photo bodies while reading", async () => {
  assert.equal(
    await readBoundedResponseByteLength(
      new Response(new Uint8Array([1, 2, 3])),
      "photo proxy",
      3
    ),
    3
  );

  await assert.rejects(
    () =>
      readBoundedResponseByteLength(
        new Response(new Uint8Array(), { headers: { "content-length": "4" } }),
        "photo proxy",
        3
      ),
    /configured byte cap/
  );

  await assert.rejects(
    () =>
      readBoundedResponseByteLength(
        new Response(new Uint8Array([1, 2, 3, 4])),
        "photo proxy",
        3
      ),
    /oversized response payload/
  );
});

test("parseApiBaseUrl rejects non-local HTTP unless explicitly allowed", () => {
  assert.throws(
    () => parseApiBaseUrl("http://api.example.com", false),
    /SMOKE_ALLOW_INSECURE=true/
  );
  for (const value of [
    "https://10.0.0.5",
    "https://172.16.0.5",
    "https://192.168.1.10",
    "https://169.254.1.10",
    "https://[fd00::1]",
    "https://[fe80::1]"
  ]) {
    assert.throws(() => parseApiBaseUrl(value, false), /must use a valid public host/);
  }
  for (const value of [
    "https://bad_host",
    "https://-api.example.com",
    "https://api-.example.com",
    "https://api..example.com",
    "https://example"
  ]) {
    assert.throws(() => parseApiBaseUrl(value, false), /must use a valid public host/);
  }
  assert.equal(
    parseApiBaseUrl("http://localhost:8000", false).toString(),
    "http://localhost:8000/",
  );
  assert.equal(
    parseApiBaseUrl("http://0.0.0.0:8000", false).toString(),
    "http://0.0.0.0:8000/",
  );
  assert.equal(
    parseApiBaseUrl("http://[::1]:8000", false).toString(),
    "http://[::1]:8000/",
  );
  assert.equal(
    parseApiBaseUrl("http://api.example.com", true).toString(),
    "http://api.example.com/",
  );
});

test("parseApiBaseUrl rejects credentialed or contaminated URLs", () => {
  const errorPattern = /without whitespace, credentials, path prefixes, query strings, or fragments/;
  for (const value of [
    "https://user:password@api.example.com",
    "https://api.example.com/@health",
    "https://api.example.com/v1",
    "https://api.example.com?token=value",
    "https://api.example.com#fragment",
    "https://api.example.com/bad path"
  ]) {
    assert.throws(() => parseApiBaseUrl(value, false), errorPattern);
  }
});

test("assertResponseUrl rejects unsafe response URLs but allows photo proxy queries", () => {
  const config = { allowInsecure: false };
  assert.equal(
    assertResponseUrl(
      config,
      "https://api.example.com/places/00000000-0000-4000-8000-000000000000/photo?name=places%2Fabc%2Fphotos%2Fdef",
      "photo url"
    ).toString(),
    "https://api.example.com/places/00000000-0000-4000-8000-000000000000/photo?name=places%2Fabc%2Fphotos%2Fdef"
  );
  for (const value of [
    "https://user:password@example.com/photo.jpg",
    "https://example.com/@photo.jpg",
    "https://example.com/photo bad.jpg",
    "ftp://example.com/photo.jpg"
  ]) {
    assert.throws(() => assertResponseUrl(config, value, "photo url"), /safe HTTP\(S\) URL/);
  }
});

test("assertPlaceSummary requires explainable ranked discovery results", () => {
  const config = { allowInsecure: false, radiusMeters: 2500 };
  const place = {
    place_id: "00000000-0000-4000-8000-000000000000",
    name: "Museum",
    category_labels: ["museum"],
    latitude: 32.0853,
    longitude: 34.7818,
    distance_meters: 250,
    is_open_now: true,
    score: 0.91,
    reason: "Highly rated, close to you, and open now.",
    photo_url: null,
    photo_attribution_uri: "https://example.com/photographer"
  };

  assert.doesNotThrow(() => assertPlaceSummary(config, place, 0));
  assert.throws(
    () => assertPlaceSummary(config, { ...place, score: null }, 0),
    /ranking score/
  );
  assert.throws(
    () => assertPlaceSummary(config, { ...place, reason: null }, 0),
    /recommendation reason/
  );
  assert.throws(
    () => assertPlaceSummary(config, { ...place, reason: "x".repeat(301) }, 0),
    /recommendation reason/
  );
  assert.throws(
    () => assertPlaceSummary(config, { ...place, photo_attribution_uri: "ftp://example.com" }, 0),
    /safe HTTP\(S\) URL/
  );
  assert.doesNotThrow(() =>
    assertPlaceSummary({ ...config, filters: { open_now: true } }, place, 0)
  );
  assert.throws(
    () =>
      assertPlaceSummary({ ...config, filters: { open_now: true } }, { ...place, is_open_now: null }, 0),
    /must be open now/
  );
  assert.throws(
    () =>
      assertPlaceSummary({ ...config, filters: { open_now: true } }, { ...place, is_open_now: false }, 0),
    /must be open now/
  );
});

test("assertDiscoveryResponse requires launch-city quality signals", () => {
  const config = {
    allowInsecure: false,
    radiusMeters: 2500,
    minResults: 1,
    requireProviderRefresh: false,
    requirePhoto: false
  };
  const place = {
    place_id: "00000000-0000-4000-8000-000000000000",
    name: "Museum",
    category_labels: ["museum"],
    latitude: 32.0853,
    longitude: 34.7818,
    distance_meters: 420,
    is_open_now: true,
    score: 0.91,
    reason: "Highly rated, close to you, and open now.",
    photo_url: null,
    photo_attribution_uri: null
  };
  const response = {
    results: [place],
    source: "database",
    stale: false
  };

  assert.doesNotThrow(() => assertDiscoveryResponse(config, response));
  assert.throws(
    () =>
      assertDiscoveryResponse(config, {
        ...response,
        results: [{ ...place, category_labels: [] }]
      }),
    /at least one category label/
  );
  assert.throws(
    () =>
      assertDiscoveryResponse(config, {
        ...response,
        results: [{ ...place, distance_meters: null }]
      }),
    /distance_meters/
  );
  assert.throws(
    () =>
      assertDiscoveryResponse(config, {
        ...response,
        results: [{ ...place, distance_meters: 2501 }]
      }),
    /between 0 and 2500/
  );
  assert.throws(
    () =>
      assertDiscoveryResponse(config, {
        ...response,
        stale: true
      }),
    /stale discovery results/
  );
  assert.throws(
    () =>
      assertDiscoveryResponse(config, {
        ...response,
        stale: undefined
      }),
    /stale discovery results/
  );
  assert.throws(
    () =>
      assertDiscoveryResponse(config, {
        ...response,
        results: [place, place]
      }),
    /duplicate place_id/
  );
});

test("assertPlaceDetailResponse validates public detail quality signals", () => {
  const config = {
    allowInsecure: false,
    maxDataFreshnessHours: 72,
    nowMs: Date.parse("2026-06-11T00:00:00Z")
  };
  const placeId = "00000000-0000-4000-8000-000000000000";
  const detail = {
    place_id: placeId,
    name: "Museum",
    category_labels: ["museum"],
    latitude: 32.0853,
    longitude: 34.7818,
    data_freshness_at: "2026-06-09T00:00:00Z",
    website_uri: "https://example.com/place",
    phone_number: "+1 (555) 123-4567",
    photos: [
      {
        name: "places/abc/photos/def",
        url: "https://api.example.com/places/00000000-0000-4000-8000-000000000000/photo?name=places%2Fabc%2Fphotos%2Fdef",
        width_px: 1200,
        height_px: 800,
        attribution: "Example photographer",
        attribution_uri: "https://example.com/photographer"
      }
    ]
  };

  assert.doesNotThrow(() => assertPlaceDetailResponse(config, detail, placeId));
  assert.throws(
    () => assertPlaceDetailResponse(config, { ...detail, category_labels: [] }, placeId),
    /at least one category label/
  );
  assert.throws(
    () =>
      assertPlaceDetailResponse(
        config,
        { ...detail, data_freshness_at: "2026-06-07T23:59:59Z" },
        placeId
      ),
    /within 72 hours/
  );
  assert.throws(
    () =>
      assertPlaceDetailResponse(
        config,
        { ...detail, data_freshness_at: "2026-06-11T00:06:00Z" },
        placeId
      ),
    /must not be in the future/
  );
  assert.throws(
    () => assertPlaceDetailResponse(config, { ...detail, website_uri: "ftp://example.com" }, placeId),
    /safe HTTP\(S\) URL/
  );
  assert.throws(
    () => assertPlaceDetailResponse(config, { ...detail, phone_number: "javascript:alert(1)" }, placeId),
    /safe phone number/
  );
  assert.throws(
    () =>
      assertPlaceDetailResponse(
        config,
        {
          ...detail,
          photos: Array.from({ length: 21 }, (_, index) => ({
            ...detail.photos[0],
            name: `places/abc/photos/${index}`
          }))
        },
        placeId
      ),
    /at most 20/
  );
  assert.throws(
    () =>
      assertPlaceDetailResponse(
        config,
        { ...detail, photos: [{ ...detail.photos[0], name: "" }] },
        placeId
      ),
    /must include a name/
  );
  assert.throws(
    () =>
      assertPlaceDetailResponse(
        config,
        { ...detail, photos: [{ ...detail.photos[0], url: "ftp://example.com/photo.jpg" }] },
        placeId
      ),
    /safe HTTP\(S\) URL/
  );
  assert.throws(
    () =>
      assertPlaceDetailResponse(
        config,
        { ...detail, photos: [{ ...detail.photos[0], width_px: 0 }] },
        placeId
      ),
    /width_px/
  );
});

test("readConfig rejects unsupported smoke discovery filters", () => {
  assert.throws(
    () => readConfig({ SMOKE_API_BASE_URL: "https://api.example.com", SMOKE_BUDGET: "cheap" }),
    /SMOKE_BUDGET/
  );
  assert.throws(
    () =>
      readConfig({
        SMOKE_API_BASE_URL: "https://api.example.com",
        SMOKE_CATEGORIES: Array.from({ length: 13 }, (_, index) => `cat${index}`).join(",")
      }),
    /SMOKE_CATEGORIES can include at most 12 items/
  );
  assert.throws(
    () => readConfig({ SMOKE_API_BASE_URL: "https://api.example.com", SMOKE_CATEGORIES: "!!!" }),
    /SMOKE_CATEGORIES items must include at least one letter or number/
  );
  assert.throws(
    () =>
      readConfig({
        SMOKE_API_BASE_URL: "https://api.example.com",
        SMOKE_LIMIT: "2",
        SMOKE_MIN_RESULTS: "3"
      }),
    /SMOKE_MIN_RESULTS cannot be greater than SMOKE_LIMIT/
  );
  assert.throws(
    () =>
      readConfig({
        SMOKE_API_BASE_URL: "https://api.example.com",
        SMOKE_MAX_DATA_FRESHNESS_HOURS: "0"
      }),
    /SMOKE_MAX_DATA_FRESHNESS_HOURS/
  );
});

test("normalizeLanguageCode mirrors the backend language-tag boundary", () => {
  assert.equal(normalizeLanguageCode(" HE "), "he");
  assert.equal(normalizeLanguageCode("pt_BR"), "pt-br");
  assert.throws(() => normalizeLanguageCode("bad/language"), /language tag/);
  assert.throws(() => normalizeLanguageCode(""), /language tag/);
});
