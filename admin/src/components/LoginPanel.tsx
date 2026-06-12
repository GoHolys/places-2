import { FormEvent, useState } from "react";

import {
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  login,
  logout
} from "../api/adminApi";
import { storeAdminTokens } from "../api/client";
import { formatAdminTextSnippet } from "../utils/formatAdminText";

type Props = {
  onLogin: () => void;
};

export function LoginPanel({ onLogin }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function clearLoginFormInputs() {
    setEmail("");
    setPassword("");
  }

  function clearLoginPasswordInput() {
    setPassword("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const session = await login(email, password);
      if (session.user.role !== "admin") {
        clearLoginFormInputs();
        await logout(session.refresh_token).catch(() => undefined);
        setError("Admin role is required.");
        return;
      }
      try {
        storeAdminTokens({
          accessToken: session.access_token,
          refreshToken: session.refresh_token
        });
      } catch (error) {
        await logout(session.refresh_token).catch(() => undefined);
        throw error;
      }
      clearLoginFormInputs();
      onLogin();
    } catch (error) {
      clearLoginPasswordInput();
      setError(errorMessage(error, "Login failed."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-full items-center justify-center p-6">
      <form
        onSubmit={(event) => void submit(event)}
        className="w-full max-w-sm rounded-lg border border-line bg-white p-5 shadow-sm"
      >
        <h1 className="text-xl font-black">Admin Login</h1>
        <label className="mt-4 block text-sm font-bold text-muted" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          value={email}
          autoComplete="email"
          onChange={(event) =>
            setEmail(boundedLoginInputValue(event.target.value, AUTH_EMAIL_MAX_LENGTH))
          }
          className="mt-1 w-full rounded-md border border-line px-3 py-2"
          disabled={submitting}
          maxLength={AUTH_EMAIL_MAX_LENGTH}
          type="email"
          required
        />
        <label className="mt-4 block text-sm font-bold text-muted" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          value={password}
          autoComplete="current-password"
          onChange={(event) =>
            setPassword(boundedLoginInputValue(event.target.value, AUTH_PASSWORD_MAX_LENGTH))
          }
          className="mt-1 w-full rounded-md border border-line px-3 py-2"
          disabled={submitting}
          maxLength={AUTH_PASSWORD_MAX_LENGTH}
          type="password"
          required
        />
        {error ? (
          <p className="mt-3 max-w-full break-words text-sm font-bold text-red-700" role="alert">
            {error}
          </p>
        ) : null}
        <button
          aria-label="Sign in to admin dashboard"
          className="mt-5 w-full rounded-md bg-ink px-4 py-2 font-bold text-white disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          {submitting ? "Signing in" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

function errorMessage(error: unknown, fallback: string) {
  return formatAdminTextSnippet(error instanceof Error ? error.message : null) || fallback;
}

function boundedLoginInputValue(value: string, maxLength: number) {
  return value.slice(0, maxLength);
}
