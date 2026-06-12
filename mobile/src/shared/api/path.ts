import { z } from "zod";

const uuidSchema = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());

export function uuidValue(value: string) {
  return uuidSchema.parse(value);
}

export function optionalUuidValue(value: string | undefined) {
  return value === undefined ? undefined : uuidValue(value);
}

export function safeUuidValue(value: unknown) {
  const parsed = uuidSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function uuidPathSegment(value: string) {
  return encodeURIComponent(uuidValue(value));
}
