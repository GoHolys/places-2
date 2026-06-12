import {
  createRouteEstimate,
  estimatedTravelMinutes,
  MAX_ROUTE_STOPS,
  orderRoute,
  validRoutePoint
} from "./routePlanning";

const start = { latitude: 32.0853, longitude: 34.7818, is_open_now: true };
const near = { latitude: 32.086, longitude: 34.782, is_open_now: false };
const far = { latitude: 32.1, longitude: 34.8, is_open_now: true };

describe("routePlanning", () => {
  it("orders saved places by nearest next stop", () => {
    const ordered = orderRoute([start, far, near]);

    expect(ordered).toEqual([start, near, far]);
  });

  it("orders saved places from the current location when provided", () => {
    const ordered = orderRoute([far, near], start);

    expect(ordered).toEqual([near, far]);
  });

  it("estimates route distance, walking/transit time, closed stops, and map URLs", () => {
    const estimate = createRouteEstimate([start, far, near]);

    expect(estimate.orderedPlaces).toEqual([start, near, far]);
    expect(estimate.distanceMeters).toBeGreaterThan(1000);
    expect(estimate.walkingMinutes).toBeGreaterThan(10);
    expect(estimate.transitMinutes).toBeGreaterThan(8);
    expect(estimate.closedCount).toBe(1);
    expect(estimate.directionsUrl).toContain("https://www.google.com/maps/dir/");
    expect(estimate.walkingDirectionsUrl).toContain("travelmode=walking");
    expect(estimate.transitDirectionsUrl).toContain("travelmode=transit");
  });

  it("limits large routes to the supported stop count", () => {
    const places = Array.from({ length: MAX_ROUTE_STOPS + 1 }, (_, index) => ({
      latitude: 32 + index * 0.001,
      longitude: 34 + index * 0.001
    }));

    const estimate = createRouteEstimate(places);

    expect(estimate.limited).toBe(true);
    expect(estimate.orderedPlaces).toHaveLength(MAX_ROUTE_STOPS);
  });

  it("orders before limiting large routes from the current location", () => {
    const veryFar = { latitude: 33.5, longitude: 35.5 };
    const places = [
      veryFar,
      ...Array.from({ length: MAX_ROUTE_STOPS }, (_, index) => ({
        latitude: start.latitude + (index + 1) * 0.0001,
        longitude: start.longitude + (index + 1) * 0.0001
      }))
    ];

    const estimate = createRouteEstimate(places, start);

    expect(estimate.limited).toBe(true);
    expect(estimate.orderedPlaces).toHaveLength(MAX_ROUTE_STOPS);
    expect(estimate.orderedPlaces).not.toContain(veryFar);
  });

  it("returns no stops when the route stop cap is zero", () => {
    expect(orderRoute([start, near], undefined, 0)).toEqual([]);
  });

  it("uses the current location when estimating route order", () => {
    const estimate = createRouteEstimate([far, near], start);

    expect(estimate.orderedPlaces).toEqual([near, far]);
  });

  it("includes the current location leg in route distance estimates", () => {
    const withoutOrigin = createRouteEstimate([near, far]);
    const withOrigin = createRouteEstimate([near, far], start);

    expect(withOrigin.distanceMeters).toBeGreaterThan(withoutOrigin.distanceMeters);
    expect(withOrigin.walkingMinutes).toBeGreaterThanOrEqual(withoutOrigin.walkingMinutes);
    expect(withOrigin.directionsUrl).toContain("origin=32.0853%2C34.7818");
  });

  it("drops invalid route stops before building a directions URL", () => {
    const invalid = { latitude: Number.NaN, longitude: 34.78 };
    const estimate = createRouteEstimate([start, invalid, near], {
      latitude: 91,
      longitude: 34
    });

    expect(estimate.orderedPlaces).toEqual([start, near]);
    expect(estimate.directionsUrl).not.toContain("NaN");
    expect(estimate.transitDirectionsUrl).not.toContain("NaN");
    expect(estimate.directionsUrl).not.toContain("origin=");
  });

  it("does not mark routes as limited when only invalid extra stops are dropped", () => {
    const invalidStops = Array.from({ length: MAX_ROUTE_STOPS + 3 }, () => ({
      latitude: Number.NaN,
      longitude: 34.78
    }));

    const estimate = createRouteEstimate([start, near, ...invalidStops]);

    expect(estimate.orderedPlaces).toEqual([start, near]);
    expect(estimate.limited).toBe(false);
  });

  it("validates route coordinates against backend bounds", () => {
    expect(validRoutePoint(start)).toBe(true);
    expect(validRoutePoint({ latitude: 91, longitude: 34 })).toBe(false);
    expect(validRoutePoint({ latitude: 32, longitude: Number.POSITIVE_INFINITY })).toBe(false);
    expect(validRoutePoint(null)).toBe(false);
  });

  it("uses bounded deterministic travel-time estimates", () => {
    expect(estimatedTravelMinutes(0, 80)).toBe(0);
    expect(estimatedTravelMinutes(Number.NaN, 80)).toBe(0);
    expect(estimatedTravelMinutes(1000, Number.NaN)).toBe(0);
    expect(estimatedTravelMinutes(1000, 0)).toBe(0);
    expect(estimatedTravelMinutes(1000, 250, Number.NaN)).toBe(0);
    expect(estimatedTravelMinutes(1000, 250, -1)).toBe(0);
    expect(estimatedTravelMinutes(81, 80)).toBe(2);
    expect(estimatedTravelMinutes(1000, 250, 0.5)).toBe(5);
    expect(estimatedTravelMinutes(1000, 250, 8)).toBe(12);
  });
});
