export function resolveSentryDsnFromEnvironment(configuredValues: unknown[]) {
  const configuredDsn = firstConfiguredValue(...configuredValues);
  if (!configuredDsn) {
    return null;
  }
  if (!isValidHttpsDsn(configuredDsn)) {
    throw new Error("EXPO_PUBLIC_SENTRY_DSN must be a valid HTTPS Sentry DSN.");
  }
  return configuredDsn;
}

function firstConfiguredValue(...values: unknown[]) {
  for (const value of values) {
    if (typeof value !== "string") {
      continue;
    }
    const trimmed = value.trim();
    if (trimmed && !trimmed.startsWith("${")) {
      return trimmed;
    }
  }
  return null;
}

function isValidHttpsDsn(value: string) {
  if (/\s/.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.password;
  } catch {
    return false;
  }
}
