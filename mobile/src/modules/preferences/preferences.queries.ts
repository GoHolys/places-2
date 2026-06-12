import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { clearDiscoveryResponseCaches } from "@/modules/discovery/discoveryCache";
import { discoveryQueryKey } from "@/modules/discovery/discovery.keys";

import { fetchPreferences, updatePreferences } from "./preferences.api";

export const preferencesQueryKey = ["preferences"] as const;

export function userPreferencesQueryKey(userId: string | null) {
  return [...preferencesQueryKey, userId] as const;
}

export function usePreferences(userId: string | null, enabled = Boolean(userId)) {
  return useQuery({
    queryKey: userPreferencesQueryKey(userId),
    queryFn: fetchPreferences,
    enabled: enabled && Boolean(userId)
  });
}

export function useUpdatePreferences(userId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updatePreferences,
    onSuccess: (data) => {
      if (userId) {
        queryClient.setQueryData(userPreferencesQueryKey(userId), data);
      }
      clearDiscoveryResponseCaches();
      void queryClient.invalidateQueries({ queryKey: discoveryQueryKey });
    }
  });
}
