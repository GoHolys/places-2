import { useQuery } from "@tanstack/react-query";

import { shouldRetryMobileQuery } from "@/shared/api/queryRetries";

import { NearbyDiscoveryInput, fetchNearbyDiscovery } from "./discovery.api";
import { nearbyDiscoveryQueryKey } from "./discovery.keys";

export function useNearbyDiscovery(userId: string | null, input: NearbyDiscoveryInput | null) {
  return useQuery({
    queryKey: nearbyDiscoveryQueryKey(userId, input),
    queryFn: () => {
      if (!input) {
        throw new Error("Location is required");
      }
      return fetchNearbyDiscovery(input);
    },
    enabled: Boolean(userId && input),
    staleTime: 1000 * 60 * 3,
    retry: shouldRetryMobileQuery
  });
}
