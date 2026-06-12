import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useAuthStore } from "@/modules/auth/auth.store";
import { deleteLocalValue } from "@/shared/storage/localStorage";

import { savePlace, unsavePlace } from "./saved.api";
import { savedPlacesCacheKey } from "./savedCache";
import { userSavedPlacesQueryKey } from "./saved.queries";

type SavePlaceInput = {
  placeId: string;
  collectionName?: string;
};

type UnsavePlaceInput = string | {
  placeId: string;
  collectionName?: string;
};

export function useSavePlaceMutation() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? null);
  return useMutation({
    mutationFn: (input: SavePlaceInput) =>
      savePlace(input.placeId, input.collectionName),
    onSuccess: () => {
      evictSavedPlacesCache(userId);
      return queryClient.invalidateQueries({
        queryKey: userSavedPlacesQueryKey(userId)
      });
    }
  });
}

export function useUnsavePlaceMutation() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? null);
  return useMutation({
    mutationFn: (input: UnsavePlaceInput) =>
      typeof input === "string"
        ? unsavePlace(input)
        : unsavePlace(input.placeId, input.collectionName),
    onSuccess: () => {
      evictSavedPlacesCache(userId);
      return queryClient.invalidateQueries({
        queryKey: userSavedPlacesQueryKey(userId)
      });
    }
  });
}

function evictSavedPlacesCache(userId: string | null) {
  const cacheKey = savedPlacesCacheKey(userId);
  if (cacheKey) {
    deleteLocalValue(cacheKey);
  }
}
