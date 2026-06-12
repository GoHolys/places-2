import { z } from "zod";

const uuidSchema = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());

export function uuidValue(value: string) {
  return uuidSchema.parse(value);
}

export function uuidPathSegment(value: string) {
  return encodeURIComponent(uuidValue(value));
}
