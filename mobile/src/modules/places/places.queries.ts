import { useQuery } from "@tanstack/react-query";

import { fetchPlace } from "./places.api";

export function usePlace(placeId: string | null) {
  return useQuery({
    queryKey: placeQueryKey(placeId),
    queryFn: () => {
      if (!placeId) {
        throw new Error("Place id is required");
      }
      return fetchPlace(placeId);
    },
    enabled: Boolean(placeId),
    staleTime: 1000 * 60 * 10
  });
}

export function placeQueryKey(placeId: string | null) {
  return ["place", placeId] as const;
}
