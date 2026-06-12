import { z } from "zod";

import { apiRequest } from "@/shared/api/client";

import {
  AUTH_DISPLAY_NAME_MAX_LENGTH,
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  refreshTokenRequestSchema,
  tokenResponseSchema,
  userSchema
} from "./auth.schemas";

export { AUTH_DISPLAY_NAME_MAX_LENGTH, AUTH_EMAIL_MAX_LENGTH, AUTH_PASSWORD_MAX_LENGTH };
const registerPasswordMinLength = 12;

const emailRequestSchema = z
  .string()
  .transform((value) => value.trim().toLowerCase())
  .pipe(z.string().min(1).max(AUTH_EMAIL_MAX_LENGTH).email());
const loginPasswordSchema = z.string().min(1).max(AUTH_PASSWORD_MAX_LENGTH);
const registerPasswordSchema = z
  .string()
  .min(registerPasswordMinLength)
  .max(AUTH_PASSWORD_MAX_LENGTH);
const optionalDisplayNameSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() || undefined : value),
  z.string().max(AUTH_DISPLAY_NAME_MAX_LENGTH).optional()
);
const registerInputSchema = z.object({
  email: emailRequestSchema,
  password: registerPasswordSchema,
  displayName: optionalDisplayNameSchema
}).strict();
const loginInputSchema = z.object({
  email: emailRequestSchema,
  password: loginPasswordSchema
}).strict();

export function registerAccount(input: { email: string; password: string; displayName?: string }) {
  const parsed = registerInputSchema.parse(input);
  return apiRequest("/auth/register", tokenResponseSchema, {
    method: "POST",
    body: {
      email: parsed.email,
      password: parsed.password,
      display_name: parsed.displayName
    }
  });
}

export function loginAccount(input: { email: string; password: string }) {
  const parsed = loginInputSchema.parse(input);
  return apiRequest("/auth/login", tokenResponseSchema, {
    method: "POST",
    authenticated: false,
    body: {
      email: parsed.email,
      password: parsed.password
    }
  });
}

export function createGuestSession() {
  return apiRequest("/auth/guest", tokenResponseSchema, {
    method: "POST",
    authenticated: false
  });
}

export function getMe() {
  return apiRequest("/auth/me", userSchema);
}

export function logout(refreshToken: string) {
  const parsed = refreshTokenRequestSchema.parse({ refresh_token: refreshToken });
  return apiRequest("/auth/logout", z.undefined(), {
    method: "POST",
    authenticated: false,
    body: parsed
  });
}

export function deleteAccount() {
  return apiRequest("/users/me", z.undefined(), {
    method: "DELETE"
  });
}
