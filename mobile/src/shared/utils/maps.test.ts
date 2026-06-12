import {
  googleMapsDirectionsUrl,
  googleMapsMultiStopDirectionsUrl,
  MAX_GOOGLE_MAPS_ROUTE_POINTS,
  validMapPoint
} from "./maps";

const origin = { latitude: 32.0853, longitude: 34.7818 };
const stop = { latitude: 32.086, longitude: 34.782 };
const destination = { latitude: 32.1, longitude: 34.8 };

describe("maps utilities", () => {
  it("builds encoded Google Maps URLs for single destinations", () => {
    expect(googleMapsDirectionsUrl(destination)).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=32.1%2C34.8&travelmode=walking"
    );
  });

  it("builds encoded Google Maps URLs with origin and waypoints", () => {
    const url = googleMapsMultiStopDirectionsUrl([stop, destination], { origin });

    expect(url).toContain("origin=32.0853%2C34.7818");
    expect(url).toContain("waypoints=32.086%2C34.782");
    expect(url).toContain("destination=32.1%2C34.8");
  });

  it("drops invalid coordinates before URL generation", () => {
    const invalid = { latitude: Number.NaN, longitude: 34.78 };
    const url = googleMapsMultiStopDirectionsUrl([invalid, destination], {
      origin: { latitude: 91, longitude: 34 }
    });

    expect(url).not.toContain("NaN");
    expect(url).not.toContain("origin=");
    expect(googleMapsDirectionsUrl(invalid)).toBeNull();
  });

  it("rounds coordinate precision before URL generation", () => {
    expect(
      googleMapsDirectionsUrl({
        latitude: 32.085312345,
        longitude: 34.781812345
      })
    ).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=32.085312%2C34.781812&travelmode=walking"
    );
  });

  it("caps multi-stop URLs while preserving the final destination", () => {
    const points = Array.from({ length: MAX_GOOGLE_MAPS_ROUTE_POINTS + 2 }, (_, index) => ({
      latitude: 32 + index / 1000,
      longitude: 34 + index / 1000
    }));
    const decodedUrl = decodeURIComponent(googleMapsMultiStopDirectionsUrl(points) ?? "");

    expect(decodedUrl).toContain("destination=32.011,34.011");
    expect(decodedUrl).toContain("waypoints=32,34|32.001,34.001");
    expect(decodedUrl).not.toContain("32.009,34.009");
    expect(decodedUrl).not.toContain("32.01,34.01");
  });

  it("validates coordinate bounds", () => {
    expect(validMapPoint(destination)).toBe(true);
    expect(validMapPoint({ latitude: 91, longitude: 34 })).toBe(false);
    expect(validMapPoint({ latitude: 32, longitude: Number.NEGATIVE_INFINITY })).toBe(false);
    expect(validMapPoint(undefined)).toBe(false);
  });
});
