import {
  googleMapsMultiStopDirectionsUrl,
  validMapPoint,
  type MapPoint
} from "@/shared/utils/maps";

export const MAX_ROUTE_STOPS = 8;

const WALKING_METERS_PER_MINUTE = 80;
const TRANSIT_METERS_PER_MINUTE = 250;
const TRANSIT_BOARDING_BUFFER_MINUTES = 8;

export type RoutePoint = MapPoint;

export type RoutePlace = RoutePoint & {
  is_open_now?: boolean | null;
};

export type RouteEstimate<T extends RoutePlace> = {
  orderedPlaces: T[];
  distanceMeters: number;
  walkingMinutes: number;
  transitMinutes: number;
  closedCount: number;
  limited: boolean;
  directionsUrl: string | null;
  walkingDirectionsUrl: string | null;
  transitDirectionsUrl: string | null;
};

export function createRouteEstimate<T extends RoutePlace>(
  places: readonly T[],
  origin?: RoutePoint | null
): RouteEstimate<T> {
  const safeOrigin = validRoutePoint(origin) ? origin : null;
  const validPlaces = places.filter(validRoutePoint);
  const orderedPlaces = orderRoute(validPlaces, safeOrigin, MAX_ROUTE_STOPS);
  const distanceMeters = totalRouteDistanceMeters(orderedPlaces, safeOrigin);
  const walkingDirectionsUrl = googleMapsMultiStopDirectionsUrl(orderedPlaces, {
    origin: safeOrigin,
    travelMode: "walking"
  });
  const transitDirectionsUrl = googleMapsMultiStopDirectionsUrl(orderedPlaces, {
    origin: safeOrigin,
    travelMode: "transit"
  });
  return {
    orderedPlaces,
    distanceMeters,
    walkingMinutes: estimatedTravelMinutes(distanceMeters, WALKING_METERS_PER_MINUTE),
    transitMinutes: estimatedTravelMinutes(
      distanceMeters,
      TRANSIT_METERS_PER_MINUTE,
      TRANSIT_BOARDING_BUFFER_MINUTES
    ),
    closedCount: orderedPlaces.filter((place) => place.is_open_now === false).length,
    limited: validPlaces.length > MAX_ROUTE_STOPS,
    directionsUrl: walkingDirectionsUrl,
    walkingDirectionsUrl,
    transitDirectionsUrl
  };
}

export function orderRoute<T extends RoutePlace>(
  places: readonly T[],
  origin?: RoutePoint | null,
  maxStops = places.length
): T[] {
  if (maxStops <= 0) {
    return [];
  }
  const remaining = places.filter(validRoutePoint);
  const ordered: T[] = [];
  let current: RoutePoint | undefined = validRoutePoint(origin) ? origin : undefined;
  if (!current) {
    const first = remaining.shift();
    if (!first) {
      return ordered;
    }
    ordered.push(first);
    current = first;
  }
  while (remaining.length > 0 && ordered.length < maxStops) {
    if (!current) {
      break;
    }
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    remaining.forEach((candidate, index) => {
      const distance = haversineMeters(
        current.latitude,
        current.longitude,
        candidate.latitude,
        candidate.longitude
      );
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });
    const [next] = remaining.splice(nearestIndex, 1);
    if (next) {
      ordered.push(next);
      current = next;
    }
  }
  return ordered;
}

export function totalRouteDistanceMeters(
  places: readonly RoutePlace[],
  origin?: RoutePoint | null
) {
  const safePlaces = places.filter(validRoutePoint);
  const originLeg =
    validRoutePoint(origin) && safePlaces[0]
      ? haversineMeters(
          origin.latitude,
          origin.longitude,
          safePlaces[0].latitude,
          safePlaces[0].longitude
        )
      : 0;
  return safePlaces.slice(1).reduce((total, place, index) => {
    const previous = safePlaces[index];
    if (!previous) {
      return total;
    }
    return (
      total +
      haversineMeters(previous.latitude, previous.longitude, place.latitude, place.longitude)
    );
  }, originLeg);
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radiusMeters = 6371000;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  return radiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimatedTravelMinutes(
  distanceMeters: number,
  metersPerMinute: number,
  bufferMinutes = 0
) {
  if (
    distanceMeters <= 0 ||
    !Number.isFinite(distanceMeters) ||
    metersPerMinute <= 0 ||
    !Number.isFinite(metersPerMinute) ||
    bufferMinutes < 0 ||
    !Number.isFinite(bufferMinutes)
  ) {
    return 0;
  }
  return Math.max(
    1,
    Math.ceil(distanceMeters / metersPerMinute) + Math.ceil(bufferMinutes)
  );
}

export function validRoutePoint<T extends RoutePoint>(
  point: T | null | undefined
): point is T {
  return validMapPoint(point);
}
