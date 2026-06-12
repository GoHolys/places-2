export type MapPoint = {
  latitude: number;
  longitude: number;
};

type DirectionsOptions = {
  origin?: MapPoint | null;
  travelMode?: "walking" | "driving" | "bicycling" | "transit";
};

export const MAX_GOOGLE_MAPS_ROUTE_POINTS = 10;

const GOOGLE_MAPS_COORDINATE_DECIMALS = 6;

export function validMapPoint<T extends MapPoint>(point: T | null | undefined): point is T {
  return (
    point !== null &&
    point !== undefined &&
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

export function googleMapsDirectionsUrl(
  destination: MapPoint | null | undefined,
  options: DirectionsOptions = {}
) {
  if (!validMapPoint(destination)) {
    return null;
  }
  return googleMapsMultiStopDirectionsUrl([destination], options);
}

export function googleMapsMultiStopDirectionsUrl<T extends MapPoint>(
  points: readonly T[],
  options: DirectionsOptions = {}
) {
  const validPoints = boundedRoutePoints(points.filter(validMapPoint));
  const destination = validPoints.at(-1);
  if (!destination) {
    return null;
  }
  const params = new URLSearchParams({
    api: "1",
    destination: coordinatePair(destination),
    travelmode: options.travelMode ?? "walking"
  });
  if (validMapPoint(options.origin)) {
    params.set("origin", coordinatePair(options.origin));
  }
  const waypoints = validPoints.slice(0, -1).map(coordinatePair).join("|");
  if (waypoints) {
    params.set("waypoints", waypoints);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function coordinatePair(point: MapPoint) {
  return `${roundedCoordinate(point.latitude)},${roundedCoordinate(point.longitude)}`;
}

function boundedRoutePoints<T extends MapPoint>(points: readonly T[]) {
  if (points.length <= MAX_GOOGLE_MAPS_ROUTE_POINTS) {
    return [...points];
  }
  const destination = points.at(-1);
  if (!destination) {
    return [];
  }
  return [...points.slice(0, MAX_GOOGLE_MAPS_ROUTE_POINTS - 1), destination];
}

function roundedCoordinate(value: number) {
  const rounded = Number(value.toFixed(GOOGLE_MAPS_COORDINATE_DECIMALS));
  return Object.is(rounded, -0) ? 0 : rounded;
}
