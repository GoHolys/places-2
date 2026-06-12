import { useLocalSearchParams } from "expo-router";

import { PlaceDetailsScreen } from "@/modules/places/screens/PlaceDetailsScreen";
import { EmptyState } from "@/shared/ui/EmptyState";

export default function PlaceRoute() {
  const params = useLocalSearchParams<{ placeId?: string | string[] }>();
  if (!params.placeId) {
    return <EmptyState title="Place unavailable." />;
  }
  return <PlaceDetailsScreen placeId={params.placeId} />;
}
