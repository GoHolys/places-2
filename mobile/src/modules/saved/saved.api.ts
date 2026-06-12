import { z } from "zod";

import { apiRequest } from "@/shared/api/client";
import { uuidPathSegment, uuidValue } from "@/shared/api/path";

import { requireCollectionName } from "./collectionNames";
import { savedPlacesSchema } from "./saved.schemas";

export const savePlaceRequestSchema = z.object({
  place_id: z.string().uuid(),
  collection_name: z.string().min(1).max(80)
}).strict();

export function fetchSavedPlaces() {
  return apiRequest("/saved-places", savedPlacesSchema);
}

export function savePlace(placeId: string, collectionName = "want_to_visit") {
  const normalizedPlaceId = uuidValue(placeId);
  const normalizedCollectionName = requireCollectionName(collectionName);
  const body = savePlaceRequestSchema.parse({
    place_id: normalizedPlaceId,
    collection_name: normalizedCollectionName
  });
  return apiRequest("/saved-places", z.undefined(), {
    method: "POST",
    body
  });
}

export function unsavePlace(placeId: string, collectionName?: string) {
  const params = new URLSearchParams();
  if (collectionName !== undefined) {
    params.set("collection_name", requireCollectionName(collectionName));
  }
  const query = params.toString();
  return apiRequest(
    `/saved-places/${uuidPathSegment(placeId)}${query ? `?${query}` : ""}`,
    z.undefined(),
    {
      method: "DELETE"
    }
  );
}
