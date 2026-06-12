import { z } from "zod";

import { placeSummarySchema } from "../discovery/discovery.schemas";
import { collectionNameMaxLength, collectionNamePattern } from "./collectionNames";

const maxSavedPlacesResponseItems = 200;
const collectionNameSchema = z
  .string()
  .min(1)
  .max(collectionNameMaxLength)
  .regex(collectionNamePattern);

export const savedPlaceSchema = placeSummarySchema.extend({
  collection_name: collectionNameSchema
}).strict();

export const savedPlacesSchema = z.object({
  results: z.array(savedPlaceSchema).max(maxSavedPlacesResponseItems)
}).strict();

export const savedPlacesCacheSchema = z.object({
  user_id: z.string().uuid(),
  cached_at: z.number().int().nonnegative(),
  saved_places: savedPlacesSchema
}).strict();

export type SavedPlaces = z.infer<typeof savedPlacesSchema>;
export type SavedPlacesCache = z.infer<typeof savedPlacesCacheSchema>;
