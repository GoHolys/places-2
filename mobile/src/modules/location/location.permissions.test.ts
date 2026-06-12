import * as Location from "expo-location";

import {
  coordinatesFromLocationCandidate,
  geocodeLocation,
  normalizeManualLocationQuery,
  requestCurrentLocation
} from "./location.permissions";

jest.mock("expo-location", () => ({
  geocodeAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 }
}));

const mockedGeocodeAsync = Location.geocodeAsync as jest.MockedFunction<
  typeof Location.geocodeAsync
>;
const mockedRequestForegroundPermissionsAsync =
  Location.requestForegroundPermissionsAsync as jest.MockedFunction<
    typeof Location.requestForegroundPermissionsAsync
  >;
const mockedGetCurrentPositionAsync = Location.getCurrentPositionAsync as jest.MockedFunction<
  typeof Location.getCurrentPositionAsync
>;

describe("location permissions", () => {
  beforeEach(() => {
    mockedGeocodeAsync.mockReset();
    mockedRequestForegroundPermissionsAsync.mockReset();
    mockedGetCurrentPositionAsync.mockReset();
  });

  it("normalizes and bounds manual location queries", () => {
    expect(normalizeManualLocationQuery("  Tel Aviv  ")).toBe("Tel Aviv");
    expect(normalizeManualLocationQuery("  Tel \n\t Aviv   Yafo  ")).toBe(
      "Tel Aviv Yafo"
    );
    expect(normalizeManualLocationQuery("   ")).toBeNull();
    expect(normalizeManualLocationQuery("a".repeat(121))).toBeNull();
    expect(normalizeManualLocationQuery("https://example.com")).toBeNull();
    expect(normalizeManualLocationQuery("mailto:user@example.com")).toBeNull();
    expect(normalizeManualLocationQuery("javascript:alert(1)")).toBeNull();
    expect(normalizeManualLocationQuery("Paris: Latin Quarter")).toBe(
      "Paris: Latin Quarter"
    );
    expect(normalizeManualLocationQuery("museum<script>")).toBeNull();
    expect(normalizeManualLocationQuery("@")).toBeNull();
  });

  it("rejects invalid geocoder coordinates", () => {
    expect(
      coordinatesFromLocationCandidate(
        { latitude: 32.08531234, longitude: 34.78181234 },
        "Tel Aviv"
      )
    ).toEqual({
      latitude: 32.08531,
      longitude: 34.78181,
      label: "Tel Aviv"
    });
    expect(coordinatesFromLocationCandidate({ latitude: 91, longitude: 34 }, "bad")).toBeNull();
    expect(
      coordinatesFromLocationCandidate({ latitude: 32, longitude: Number.NaN }, "bad")
    ).toBeNull();
    expect(coordinatesFromLocationCandidate(undefined, "bad")).toBeNull();
  });

  it("geocodes the trimmed query and filters invalid responses", async () => {
    mockedGeocodeAsync.mockResolvedValueOnce([
      { latitude: 32.0853, longitude: 34.7818 }
    ] as Awaited<ReturnType<typeof Location.geocodeAsync>>);
    mockedGeocodeAsync.mockResolvedValueOnce([
      { latitude: 132, longitude: 34.7818 }
    ] as Awaited<ReturnType<typeof Location.geocodeAsync>>);

    await expect(geocodeLocation("  Tel \n Aviv  ")).resolves.toEqual({
      latitude: 32.0853,
      longitude: 34.7818,
      label: "Tel Aviv"
    });
    await expect(geocodeLocation("bad")).resolves.toBeNull();
    await expect(geocodeLocation("a".repeat(121))).resolves.toBeNull();

    expect(mockedGeocodeAsync).toHaveBeenCalledTimes(2);
    expect(mockedGeocodeAsync).toHaveBeenCalledWith("Tel Aviv");
  });

  it("distinguishes current-location permission and availability outcomes", async () => {
    mockedRequestForegroundPermissionsAsync
      .mockResolvedValueOnce({ status: "granted" } as Awaited<
        ReturnType<typeof Location.requestForegroundPermissionsAsync>
      >)
      .mockResolvedValueOnce({ status: "denied" } as Awaited<
        ReturnType<typeof Location.requestForegroundPermissionsAsync>
      >)
      .mockResolvedValueOnce({ status: "granted" } as Awaited<
        ReturnType<typeof Location.requestForegroundPermissionsAsync>
      >)
      .mockRejectedValueOnce(new Error("permissions unavailable"));
    mockedGetCurrentPositionAsync
      .mockResolvedValueOnce({
        coords: { latitude: 32.08531234, longitude: 34.78181234 }
      } as Awaited<ReturnType<typeof Location.getCurrentPositionAsync>>)
      .mockResolvedValueOnce({
        coords: { latitude: 132, longitude: 34.78181234 }
      } as Awaited<ReturnType<typeof Location.getCurrentPositionAsync>>);

    await expect(requestCurrentLocation()).resolves.toEqual({
      status: "granted",
      coordinates: { latitude: 32.08531, longitude: 34.78181, label: "Near me" }
    });
    await expect(requestCurrentLocation()).resolves.toEqual({ status: "denied" });
    await expect(requestCurrentLocation()).resolves.toEqual({ status: "unavailable" });
    await expect(requestCurrentLocation()).resolves.toEqual({ status: "unavailable" });

    expect(mockedGetCurrentPositionAsync).toHaveBeenCalledTimes(2);
    expect(mockedGetCurrentPositionAsync).toHaveBeenCalledWith({
      accuracy: Location.Accuracy.Balanced
    });
  });
});
