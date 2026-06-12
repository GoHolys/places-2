import { useQuery } from "@tanstack/react-query";

import { fetchSavedPlaces } from "./saved.api";

export const savedPlacesQueryKey = ["saved-places"] as const;

export function userSavedPlacesQueryKey(userId: string | null) {
  return [...savedPlacesQueryKey, userId] as const;
}

export function useSavedPlaces(userId: string | null, enabled = Boolean(userId)) {
  return useQuery({
    queryKey: userSavedPlacesQueryKey(userId),
    queryFn: fetchSavedPlaces,
    enabled: enabled && Boolean(userId),
    staleTime: 1000 * 60 * 5
  });
}
